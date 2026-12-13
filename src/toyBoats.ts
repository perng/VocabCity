import * as THREE from "three";
import type { CityLife } from "./ambient";
import { CITY, LANE_HALF, LANE_ZS } from "./layout";
import { Masonry } from "./masonry";

const navy = "#172e4e", cream = "#fff4cd", gold = "#ffb31b", red = "#df3732", teal = "#108387";
type Boat = "duck" | "tug" | "swan" | "ferry";

// Waterline at y=0, bow towards +z. Merge everything that rocks together.
function makeBoat(kind: Boat) {
  const hull = new Masonry();
  const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, pitch = 0) =>
    hull.add(new THREE.SphereGeometry(1, 16, 10).scale(rx, ry, rz), x, y, z, color, 0, pitch);
  const band = (y: number, top: number, bottom: number, height: number, color: string) =>
    hull.add(new THREE.CylinderGeometry(top, bottom, height, 24).scale(1, 1, 1.97), 0, y, 0, color);
  const stack = (y: number, z: number, r: number, h: number, color: string) =>
    hull.add(new THREE.CylinderGeometry(r, r, h, 16), 0, y, z, color);
  const sides = [-1, 1];
  const duck = kind === "duck", tug = kind === "tug";
  if (duck || kind === "swan") {
    const feathers = duck ? "#ffce24" : "#fff9ee", trim = duck ? teal : "#c54672";
    band(.03, .645, .525, .41, trim);
    band(.225, .66, .63, .13, cream);
    ball(0, .34, -.09, .63, .33, 1.2, feathers);
    // Neck, head, double bill and little sailor's cap.
    ball(0, .71, .8, .24, .53, .25, feathers, -.15);
    const y = duck ? .99 : 1.18;
    ball(0, y, .86, .41, .39, .39, feathers);
    ball(0, y - .089, 1.28, .245, .077, .23, "#db5521");
    ball(0, y - .046, 1.27, .26, .079, .25, "#ff9026");
    for (const s of sides) {
      ball(s * .309, y + .035, 1.083, .056, .078, .056, navy);
      ball(s * .345, y + .062, 1.106, .018, .02, .018, cream);
      ball(s * .369, y - .08, .985, .022, .053, .085, "#fb8263");
      ball(s * .54, .438, -.23, .146, .235, .628, duck ? "#ffa11e" : "#a3d7ee", .22);
      for (let i = 0; i < 3; i++)
        ball(s * .652, .487 - i * .037, -.38 + .148 * i, .047, .07, .188, feathers, .46);
    }
    stack(y + .365, .827, .225, .085, navy);
    stack(y + .425, .827, .26, .086, cream);
    ball(0, y + .488, .827, .061, .05, .061, trim);

    // A little passenger in a life jacket, sitting behind the duck's neck.
    const skin = duck ? "#ac6036" : "#f3b684";
    ball(0, .66, -.262, .4, .119, .53, trim);
    ball(0, .84, -.34, .243, .285, .19, red);
    ball(0, 1.154, -.325, .238, .249, .23, skin);
    ball(0, 1.305, -.337, .254, .175, .246, trim);
    stack(1.286, -.329, .266, .069, cream);
    ball(0, 1.49, -.344, .087, .084, .087, red);
    for (const s of sides) {
      ball(s * .093, 1.156, -.114, .023, .034, .024, navy);
      ball(s * .21, .89, -.176, .085, .084, .206, trim);
      ball(s * .21, .893, .017, .071, .066, .072, gold);
    }
    ball(0, .92, .073, .26, .031, .073, navy);
  } else {
    const paint = tug ? red : teal, roof = tug ? gold : red;
    band(.012, .65, .51, .38, paint);
    band(.215, .67, .65, .08, cream);
    band(.285, .69, .67, .078, navy);
    band(.328, .65, .65, .04, "#edb768");
    hull.box(.95, .72, 1.33, 0, .71, -.06, cream);
    hull.box(1.09, .113, 1.49, 0, 1.081, -.06, roof);
    hull.box(.98, .09, 1.37, 0, 1.16, -.06, paint);
    for (const s of sides) {
      for (const z of [-.47, -.06, .35]) {
        hull.box(.029, .305, .327, s * .476, .811, z, navy);
        hull.box(.031, .226, .262, s * .479, .811, z, "#5bbac7");
      }
      for (const z of [-.838, .838]) {
        hull.add(new THREE.TorusGeometry(.155, .051, 7, 18), s * .543, .325, z, red, 0, 0, Math.PI / 2);
        for (const j of sides) hull.box(.113, .107, .076, s * .543, .325 + .154 * j, z, cream);
      }
      for (const z of [-.73, .61]) hull.box(.35, .32, .027, s * .21, .807, z, navy);
      ball(s * .246, .496, .613, .042, .063, .024, navy);
      ball(s * .155, .435, .612, .075, .028, .023, "#fd9165");
    }
    stack(1.391, -.426, .172, .401, navy);
    stack(1.466, -.426, .177, .086, roof);
    stack(1.606, -.426, .203, .089, navy);
    stack(1.455, .367, .026, .55, gold);
    ball(0, 1.744, .367, .058, .058, .058, gold);
    hull.add(new THREE.ConeGeometry(.121, .408, 4), 0, 1.612, .151, paint, 0, -Math.PI / 2);
  }
  const mesh = hull.finish(new THREE.Group());
  mesh.name = "toy-boat:" + kind;
  return mesh;
}

// Two parallel straights joined by semicircles. Distance drives both the
// position and heading so the boats keep their speed around the bends.
function circuit(x: number, z: number, half: number, radius: number, across: boolean) {
  const leg = half * 2 + Math.PI * radius;
  return {
    length: leg * 2,
    place(object: THREE.Object3D, distance: number) {
      const d = THREE.MathUtils.euclideanModulo(distance, 2 * leg);
      const side = d < leg ? 1 : -1, s = d % leg;
      const angle = Math.max(0, s - 2 * half) / radius;
      const lateral = side * radius * Math.cos(angle);
      const along = side * (Math.min(s, 2 * half) - half + radius * Math.sin(angle));
      object.position.x = x + (across ? along : lateral);
      object.position.z = z + (across ? -lateral : along);
      object.rotation.y = (across ? Math.PI / 2 : 0) + (side < 0 ? Math.PI : 0) - angle;
    },
  };
}

export function addToyBoats(scene: THREE.Scene, life: CityLife) {
  const models = { duck: makeBoat("duck"), swan: makeBoat("swan"), tug: makeBoat("tug"), ferry: makeBoat("ferry") };
  const foam = new Masonry();
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    foam.add(new THREE.SphereGeometry(1, 8, 4).scale(.061 - i * .008, .018, .237 - i * .026),
      s * (.57 + .073 * i), 0, -.56 - i * .372, i % 2 ? "#b3f1e9" : "#fff9e5", 0, 0, -s * .195);
  }
  const wake = foam.finish(new THREE.Group());
  function launch(water: "sea" | "canal" | "pond", kinds: Boat[], x: number, z: number, half: number, radius: number, scale: number, speed: number, across = false) {
    const path = circuit(x, z, half, radius, across);
    const fleet = kinds.map(kind => {
      const boat = models[kind].clone(), trail = wake.clone();
      boat.scale.setScalar(scale);
      boat.rotation.order = "YXZ";
      boat.raycast = trail.raycast = () => {};
      boat.userData.water = water;
      scene.add(boat, trail);
      return { boat, trail };
    });
    let distance = path.length * .094, time = 0;
    life.add({ x, z, reach: half + radius + 110, update: (t, dt) => {
      distance = (distance + dt * speed) % path.length;
      time += dt;
      const level = water === "sea" ? -.6 + .03 * Math.sin(t * .8) : water === "pond" ? .05 : -1.1;
      fleet.forEach(({ boat, trail }, i) => {
        const along = distance + i * path.length / fleet.length;
        const phase = time * 2.1 + 4 * i;
        path.place(boat, along);
        boat.position.y = level + scale * .035 * Math.sin(phase);
        boat.rotation.z = Math.sin(phase * .74) * .053;
        boat.rotation.x = Math.cos(phase) * .037;
        // The foam lags the hull through a turn and stays flat on the water.
        path.place(trail, along - .25 * scale);
        trail.position.y = level + .016;
        trail.scale.set(scale * (1 + .06 * Math.sin(phase)), scale, scale * (.91 + .13 * Math.cos(phase)));
      });
    } });
  }

  const { pond } = CITY.park;
  launch("pond", ["duck", "swan"], pond.x, pond.z, .56, 2.88, .94, 1.06);
  // Stay inside the moored sailboats and outside the arc of Luca's sailing trip.
  launch("sea", ["tug", "duck", "ferry"], -7, 68.5, 10, 3.1, 1.46, 2.52, true);
  launch("sea", ["swan", "tug"], -49, 71, 8.6, 5.2, 1.5, 2.28, true);
  launch("sea", ["ferry", "duck"], 84, 82, 8, 5.5, 1.41, 2.36);
  // There is less than a metre of air under the stone bridges. Turn in
  // the open water at each end of a reach so the taller funnels stay clear.
  const bridges = [CITY.canal.z1 - 2, ...LANE_ZS, CITY.canal.z0 + 2];
  for (let i = 1; i < bridges.length; i++) {
    const a = bridges[i - 1], b = bridges[i];
    const half = (a - b) / 2 - LANE_HALF - 3.7;
    if (half > 0) launch("canal", i % 2 ? ["duck", "tug"] : ["ferry", "swan"], 0, (a + b) / 2, half, 1.29, .85, 1.98);
  }
}
