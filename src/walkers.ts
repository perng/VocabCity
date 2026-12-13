import * as THREE from "three";
import type { CityLife } from "./ambient";
import { CITY, ENTRY, LANE_COUNT, LANE_ZS, laneHouseCount, lanePoint } from "./layout";
import { speakingMouth, walkingOutfit } from "./people";
import type { Speaker, Utterance } from "./useGreetings";

const outfits: Parameters<typeof walkingOutfit>[] = [
  [{ skin: "#965339", hair: "#30201c", style: "curls", scarf: "#ffbf44" }, "#078985"],
  [{ skin: "#c1774c", hair: "#402320", style: "braids", scarf: "#f9e6ac" }, "#e13b39", "knit"],
  [{ skin: "#edac86", hair: "#a14c21", style: "crop", scarf: "#4e2960", beard: true }, "#db7c25"],
  [{ skin: "#e09965", hair: "#332533", style: "bob", scarf: "#fc6c5a" }, "#345baf", "beret"],
  [{ skin: "#955438", hair: "#c3b8b1", style: "bun", scarf: "#ffc77a", glasses: true }, "#83356e"],
  [{ skin: "#f0b088", hair: "#5f3929", style: "crop", scarf: "#c22041" }, "#549d49", "knit"],
  [{ skin: "#a75634", hair: "#2a1922", style: "crop", scarf: "#f3e7cd", glasses: true }, "#ac2d45"],
  [{ skin: "#e8a874", hair: "#733d2b", style: "braids", scarf: "#0e7378" }, "#e6a321"],
  [{ skin: "#995034", hair: "#25191b", style: "braids", scarf: "#fbb3be" }, "#813aa1", "beret"],
  [{ skin: "#ecad85", hair: "#632b1f", style: "bun", scarf: "#fff1d2", glasses: true }, "#cf557e"],
  [{ skin: "#b7734f", hair: "#251918", style: "bob", scarf: "#a22439" }, "#35aa82"],
  [{ skin: "#dfa378", hair: "#523324", style: "curls", scarf: "#efb425" }, "#438ac8"],
  [{ skin: "#613921", hair: "#211d1e", style: "crop", scarf: "#7ad5b5", beard: true }, "#244577"],
  [{ skin: "#b46747", hair: "#341f19", style: "crop", scarf: "#222f50" }, "#b3552f", "knit"],
  [{ skin: "#ebac75", hair: "#904023", style: "crop", scarf: "#c29148", glasses: true }, "#116855"],
  [{ skin: "#f3ab84", hair: "#f3ede6", style: "crop", scarf: "#fdf6d8", beard: true, glasses: true }, "#bc2332", "knit"],
];
const voices: (Speaker | null)[] = ["teal", null, "amber", "beret", "plum", null, "scarlet", "ochre",
  "violet", "rose", "mint", "sky", "navy", "copper", "pine", "holly"];

const smooth = THREE.MathUtils.smootherstep;
const tau = 2 * Math.PI;

function makeWalker(parts: ReturnType<typeof walkingOutfit>, shadow: THREE.Mesh) {
  const body = new THREE.Group();
  body.name = "pedestrian";
  const coat = parts.coat.clone(), face = parts.face.clone(), lids = parts.lids.clone();
  body.add(coat, shadow.clone());
  coat.add(face);
  face.add(lids);
  const speak = speakingMouth(face);
  face.position.set(0, 1.835, .015);
  const limbs = [-1, 1].map(side => {
    const shoulder = parts.sleeve.clone(), elbow = parts.glove.clone();
    const hip = parts.thigh.clone(), knee = parts.shin.clone(), ankle = parts.boot.clone();
    ankle.name = "boot";
    body.add(hip);
    hip.add(knee);
    knee.add(ankle);
    knee.position.y = ankle.position.y = -.4;
    coat.add(shoulder);
    shoulder.position.set(.238 * side, 1.41, 0);
    shoulder.add(elbow);
    elbow.position.y = -.265;
    return { side, shoulder, elbow, hip, knee, ankle };
  });
  // The people on their way somewhere don't intercept clicks on exhibits.
  body.traverse(object => { object.raycast = () => {}; });

  function pose(t: number, stride: number, amount: number, glance: number, greeting: number, child: boolean) {
    const height = .9 - amount * (.033 + .021 * Math.cos(2 * tau * stride));
    coat.position.y = height - .85;
    coat.rotation.y = .07 * amount * Math.cos(tau * stride);
    face.scale.setScalar(child ? 1.17 : 1);
    face.rotation.set(.022 * Math.sin(t * 2.2), glance, .075 * greeting);
    lids.scale.y = Math.max(.07, Math.min(1, Math.abs(t % 4.1 - 2) / .12));
    for (const { side, shoulder, elbow, hip, knee, ankle } of limbs) {
      // The planted foot travels backwards at walking speed. Solve both leg
      // angles from the ankle position so neither heel glides over the paving.
      const phase = (stride + (side < 0 ? .5 : 0)) % 1;
      const travel = phase < .5 ? 1 - 4 * phase : Math.cos(tau * phase);
      const z = .28 * travel * amount;
      const y = height - .11 + .12 * amount * Math.min(0, Math.sin(tau * phase));
      const bend = Math.acos(Math.min(1, Math.hypot(y, z) / .8));
      hip.position.set(.106 * side, height, 0);
      hip.rotation.x = -Math.atan2(z, y) - bend;
      knee.rotation.x = 2 * bend;
      ankle.rotation.x = -hip.rotation.x - knee.rotation.x;
      const lift = side > 0 ? greeting : 0;
      shoulder.rotation.set(-.06 + .32 * amount * travel * (1 - lift), 0, side * (.15 + 1.89 * lift));
      elbow.rotation.set(-.27, 0, side * (-.18 + lift * (1.12 + .28 * Math.sin(t * 7))));
    }
  }
  return { body, pose, speak };
}

// A party shares one forward-only route and clock. Across and along are
// measured in the local frame of the walk, including on curved streets.
type Member = [outfit: number, scale: number, across?: number, along?: number];
type Walk = {
  x: number; z: number; dx: number; dz: number; length: number;
  speed: number; start: number; members: Member[]; lane?: number;
  distance: number; wait: number | null; radius: number;
};

function routes() {
  const walks: Walk[] = [];
  function stroll(x: number, z: number, endX: number, endZ: number, speed: number, start: number, members: Member[], lane?: number) {
    const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz);
    const radius = 1 + Math.max(...members.map(([, , side = 0, lead = 0]) => Math.hypot(side, lead)));
    walks.push({ x, z, dx: dx / length, dz: dz / length, length, speed, start, members, lane,
      distance: length * start, wait: null, radius });
  }
  // A family crosses the quay between the guide's stand and the gate traffic.
  stroll(60, 52.6, -60, 52.6, .95, .502, [
    [0, .88, -.08, -.76], [1, .63, .12, .12], [2, .94, -.08, 1.04],
  ]);
  stroll(6, 56.4, 54, 56.4, 1.18, .14, [[3, .86, .46], [9, .84, -.46, -.32]]);
  stroll(-12, 57.6, -50, 57.6, .95, .32, [[4, .85]]);
  stroll(-12.45, 40, -12.45, 14, 1.24, .18, [[15, .96]]);
  // Two abreast in Gate Square, with a second pair just behind them.
  stroll(9.35, 14, 9.35, 38, 1.07, .46, [
    [7, .85, -.5, .58], [5, .68, .48, .77], [3, .91, -.44, -.81], [6, .9, .54, -.55],
  ]);
  stroll(7.6, 18, 7.6, 35.5, 1.11, .48, [[6, .93]]);
  // The Corso pavements sit between the arcades and toy traffic.
  stroll(-4.85, 9, -4.85, -26, 1.16, .1, [
    [8, .86, -.91, .20], [10, .84, .93, .05], [11, .9, -.01, -.34],
  ]);
  stroll(5, -26, 5, 10, 1.13, .37, [[0, .92]]);
  stroll(-5, -66, -5, -30, .96, .29, [[4, .84]]);
  stroll(5, -31, 5, -66, 1.25, .27, [[13, .82]]);
  stroll(-12, -35, -49, -35, 1.13, .63, [[12, .93]]);
  stroll(49, -37, 12, -37, 1.12, .33, [[7, .87]]);
  // Cathedral Square, the side lanes and the promenade.
  stroll(-20, -101.5, 20, -101.5, 1.19, .61, [[14, .96]]);
  stroll(-20, -98, -20, -74, 1.12, .29, [[1, .73]]);
  stroll(16.5, -73, 16.5, -98, 1.15, .59, [
    [0, .91, .94], [5, .67, .02, .38], [1, .82, -.92, -.21],
  ]);
  stroll(-25, -144, -25, -114, 1.08, .65, [[3, .88]]);
  stroll(25, -114, 25, -144, .99, .51, [[4, .89]]);
  stroll(-52, -155, 3, -155, 1.08, .86, [
    [2, .91, .57, .78], [1, .66, -.42, .45], [0, .9, .49, -.45], [5, .71, -.53, -.69],
  ]);
  stroll(62, -155, 12, -155, 1.08, .68, [[7, .89]]);
  // Canal towpaths stop short of bridges. Out in the neighbourhoods, use
  // lane-local positions to follow the actual bends between the houses.
  LANE_ZS.forEach((z, i) => {
    const south = i ? LANE_ZS[i - 1] - 8 : CITY.canal.z1;
    const x = i % 2 ? -4.65 : 5.1;
    const members: Member[] = [[(i + 6) % outfits.length, .87, i % 2 ? 0 : .45]];
    if (i % 2 === 0) members.push([(i + 1) % outfits.length, .78, -.46, -.34]);
    stroll(x, south, x, z + 8, 1.13, .34, members);
  });
  for (let lane = 0; lane < LANE_COUNT; lane++) {
    for (const side of [-1, 1]) {
      if (side > 0 && laneHouseCount(lane) <= 10) continue;
      const outfit = (lane + 2 + side) % outfits.length;
      const scale = .83 + (lane % 4) * .035;
      const members: Member[] = lane % 3 === 0 && side === -1
        ? [[outfit, scale, -.42, .6], [(outfit + 3) % outfits.length, .85, .44, .42],
           [(outfit + 5) % outfits.length, .72, -.09, -.61]]
        : [[outfit, scale]];
      // Stand the trio farther out so the inside walker clears passing buses.
      const offset = side * (members.length > 1 ? 4.1 : 3.7);
      stroll(side * 9, offset, side * 117, offset, 1.12 + side * .11, (lane * .38 + .42 + side * .2) % 1, members, lane);
    }
  }
  return walks;
}

type WalkView = { camera: THREE.Camera; walls: THREE.Box3[]; speech: () => Utterance | null };

// Only recycle a whole party outside the camera or fully behind a wall.
// The wall must cover all four corners, not just the centre of the group.
function sightLines({ camera, walls }: WalkView) {
  const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), bounds = new THREE.Box3();
  const ray = new THREE.Ray(), hit = new THREE.Vector3();
  function blocked(wall: THREE.Box3, x: number, z: number) {
    ray.direction.set(x - ray.origin.x, 0, z - ray.origin.z);
    const length = ray.direction.lengthSq();
    ray.direction.normalize();
    return ray.intersectBox(wall, hit) && hit.distanceToSquared(ray.origin) < length;
  }
  return {
    update() {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      ray.origin.copy(camera.position);
    },
    visible(x: number, z: number, r: number) {
      bounds.min.set(x - r, 0, z - r);
      bounds.max.set(x + r, 2.45, z + r);
      if (!frustum.intersectsBox(bounds)) return false;
      const { min, max } = bounds;
      return !walls.some(wall =>
        blocked(wall, min.x, min.z) && blocked(wall, min.x, max.z) &&
        blocked(wall, max.x, min.z) && blocked(wall, max.x, max.z));
    },
  };
}

export function addWalkers(scene: THREE.Scene, life: CityLife, view?: WalkView) {
  const sight = view && sightLines(view);
  const paths = routes();
  const passers: { party: number; id: Speaker; x: number; z: number; facing: boolean }[] = [];
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.4, 16), new THREE.MeshBasicMaterial({
    color: "#251f22", transparent: true, opacity: .16, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .012;
  // Pool jointly animated figures by outfit. Distant streets cost no meshes.
  const wardrobe = outfits.map(() => ({
    parts: undefined as ReturnType<typeof walkingOutfit> | undefined,
    copies: [] as ReturnType<typeof makeWalker>[], used: 0,
  }));
  let seconds = 0, first = true;
  life.add({ x: 0, z: 0, reach: Infinity, follow: true, update(_, dt, camera) {
    const viewer = first ? ENTRY : camera;
    first = false;
    seconds += dt;
    let moved = false;
    for (const pool of wardrobe) pool.used = 0;
    sight?.update();
    const talking = view?.speech();
    passers.length = 0;
    for (const [party, path] of paths.entries()) {
      const { length, speed, start, members, lane } = path;
      // If someone is watching the destination, settle there until the view
      // clears. Check the departure separately so nobody pops into sight.
      const waiting = path.wait !== null;
      if (path.wait !== null) {
        if (!dt) continue;
        path.wait = Math.max(0, path.wait - dt);
        if (path.wait > 0) continue;
        path.distance = 0;
      } else path.distance = Math.min(length, path.distance + dt * speed);
      const distance = path.distance;
      const cx = path.x + path.dx * distance, cz = path.z + path.dz * distance;
      const center = lane === undefined ? { x: cx, z: cz } : lanePoint(lane, cx);
      const x0 = center.x, z0 = center.z + (lane === undefined ? 0 : cz);
      const range = Math.hypot(x0 - viewer.x, z0 - viewer.z);
      const outside = range > 49;
      const atEnd = distance >= length;
      const inSight = (waiting || atEnd || outside) && range < 300 && sight?.visible(x0, z0, path.radius);
      if (waiting && inSight) continue;
      if (atEnd && dt && !inSight) {
        path.wait = 3 + start * 5;
        continue;
      }
      path.wait = null;
      // Keep both incoming and outgoing groups in sight beyond the usual
      // pool radius until a wall, the edge of the view or city fog hides them.
      if (outside && !inSight) continue;
      const walk = dt ? smooth(Math.min(seconds, distance / speed, (length - distance) / speed), 0, .36) : 0;
      const together = members.length > 1;

      for (let i = 0; i < members.length; i++) {
        const [outfit, scale, across = 0, lead = 0] = members[i];
        const d = distance + lead;
        let x = path.x + path.dx * d + path.dz * across;
        let z = path.z + path.dz * d - path.dx * across;
        let yaw = Math.atan2(path.dx, path.dz);
        if (lane !== undefined) {
          const point = lanePoint(lane, x);
          const ahead = lanePoint(lane, x + .1 * path.dx);
          yaw = Math.atan2(ahead.x - point.x, ahead.z - point.z);
          x = point.x;
          z += point.z;
        }
        const dx = viewer.x - x, dz = viewer.z - z, range = Math.max(.001, Math.hypot(dx, dz));
        const pool = wardrobe[outfit];
        if (pool.used === pool.copies.length) {
          pool.parts ??= walkingOutfit(...outfits[outfit]);
          const copy = makeWalker(pool.parts, shadow);
          pool.copies.push(copy);
          scene.add(copy.body);
        }
        const { body, pose, speak } = pool.copies[pool.used++];

        const inward = across > 0 ? -1 : 1;
        body.userData.party = party;
        body.userData.member = i;
        moved ||= dt > 0 || !body.visible || body.position.x !== x || body.position.z !== z;
        body.visible = true;
        body.scale.setScalar(scale);
        body.rotation.y = yaw;
        body.position.set(x, .018, z);

        const ahead = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / range;
        // A walking party keeps its identity even if a different mesh is
        // borrowed from the pool. Children wave without an adult voice.
        const id = scale >= .76 && voices[outfit];
        if (id && range <= 7) passers.push({ party, id, x, z, facing: ahead > -.25 });
        speak(dt && talking?.party === party && talking.id === id ? talking.level() : 0);
        const gaze = dt ? (1 - smooth(range, 3, 6)) * smooth(ahead, -.35, .6) : 0;
        const glance = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / range * gaze;
        // Companions exchange glances between greetings. Keep the feet tied to
        // distance so the children can take more steps at the same pace.
        const rhythm = Math.sin(seconds * 1.55 + i * 2.2 + start * tau);
        const chat = together ? inward * .55 * smooth(rhythm, -.15, .8) * (1 - gaze) * walk : 0;
        const wave = together ? gaze * smooth(rhythm, -.7, .4) : gaze;
        const stride = distance / (1.12 * scale) + i * .31;
        pose(dt ? seconds + outfit : 0, stride, walk, glance + chat, wave, scale < .76);
      }
    }
    for (const pool of wardrobe) for (let i = pool.used; i < pool.copies.length; i++) {
      const { body } = pool.copies[i];
      moved ||= body.visible;
      body.visible = false;
    }
    return moved;
  } });
  return passers;
}
