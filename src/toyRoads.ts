import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { CityLife } from "./ambient";
import { ENTRY, LANE_COUNT, lanePoint } from "./layout";
import { Masonry } from "./masonry";

const ink = "#16253c", milk = "#fff2d0", red = "#de2f31", gold = "#ffb31a";
const teal = "#008e91", glass = "#385973", sides = [-1, 1];
// Height stays below eye level, even if a visitor walks right over the parade.
const scale = .82, radius = .285;

class Toy extends Masonry {
  rounded(w: number, h: number, d: number, r: number, x: number, y: number, z: number, color: string) {
    this.add(new RoundedBoxGeometry(w, h, d, 1, r), x, y, z, color);
  }

  oval(x: number, y: number, z: number, w: number, h: number, d: number, color: string) {
    this.add(new THREE.SphereGeometry(1, 10, 7).scale(w, h, d), x, y, z, color);
  }

  // A plush passenger looking out over the side or through the windscreen.
  passenger(x: number, y: number, z: number, side: number, rabbit: boolean) {
    const fur = rabbit ? "#fff0d9" : "#c07439";
    const part = (dx: number, dy: number, dz: number, w: number, h: number, d: number, color: string) => {
      if (side) this.oval(x + side * dz, y + dy, z - side * dx, d, h, w, color);
      else this.oval(x + dx, y + dy, z + dz, w, h, d, color);
    };
    part(0, -.26, 0, .2, .22, .17, rabbit ? red : teal);
    part(0, 0, 0, .24, .215, .195, fur);
    for (const s of sides) {
      part(.135 * s, .18, 0, .078, rabbit ? .185 : .085, .072, fur);
      part(.135 * s, .19, .037, .044, rabbit ? .125 : .045, .04, "#f99383");
      part(.088 * s, .023, .18, .023, .034, .02, ink);
      part(.16 * s, -.038, .142, .038, .022, .018, "#fc8464");
    }
    part(0, -.054, .172, .091, .065, .056, milk);
    part(0, -.025, .221, .035, .024, .02, ink);
  }
}

function engine() {
  const b = new Toy();
  b.rounded(1.18, .19, 2.38, .055, 0, .43, 0, red);
  b.rounded(1.11, .45, 1, .065, 0, .72, -.61, "#1177b2");
  // A barrel boiler, brass bands, bell and flared chimney.
  const drum = (r: number, z: number, length: number, color: string) =>
    b.add(new THREE.CylinderGeometry(r, r, length, 20), 0, .925, z, color, 0, Math.PI / 2);
  drum(.41, .46, 1.32, teal);
  for (const z of [.04, .54, 1.065]) drum(.427, z, .066, gold);
  drum(.355, 1.117, .085, ink);
  drum(.205, 1.17, .085, gold);
  drum(.14, 1.215, .06, "#fff7b1");
  b.add(new THREE.CylinderGeometry(.17, .14, .38, 12), 0, 1.48, .825, ink);
  b.add(new THREE.CylinderGeometry(.25, .155, .22, 12), 0, 1.74, .825, red);
  b.add(new THREE.CylinderGeometry(.27, .27, .07, 12), 0, 1.86, .825, gold);
  b.oval(0, 1.39, .24, .144, .184, .144, gold);
  b.passenger(0, 1.34, -.61, 0, false);
  // A little conductor's cap with a peak and brass badge.
  b.add(new THREE.CylinderGeometry(.202, .17, .101, 12), 0, 1.542, -.61, ink);
  b.oval(0, 1.498, -.448, .16, .019, .098, ink);
  b.oval(0, 1.548, -.427, .036, .029, .017, gold);
  for (const s of sides) {
    for (const z of [-1.01, -.21]) b.box(.094, .87, .096, s * .48, 1.31, z, red);
    b.box(.055, .09, .98, s * .55, .93, -.61, gold);
    b.box(.024, .174, .174, s * .559, .718, -.61, milk, 0, Math.PI / 4);
    b.box(.018, .1, .1, s * .576, .718, -.61, gold, 0, Math.PI / 4);
    b.box(.06, .065, 1.28, s * .46, .657, .48, milk);
    b.oval(s * .415, .43, 1.19, .112, .105, .08, ink);
  }
  b.rounded(1.3, .18, 1.19, .085, 0, 1.78, -.61, red);
  b.box(1.28, .052, 1.14, 0, 1.699, -.61, gold);
  return b;
}

function coach(color: string, rabbit: boolean) {
  const b = new Toy();
  b.rounded(1.16, .52, 1.61, .1, 0, .61, 0, color);
  b.rounded(1.23, .115, 1.68, .055, 0, .84, 0, milk);
  for (const s of sides) {
    b.passenger(s * .308, 1.13, -.12 * s, s, rabbit);
    for (const z of [-.72, .72]) b.box(.06, .79, .06, .535 * s, 1.22, z, gold);
    for (let i = -1; i <= 1; i++) b.box(.035, .146, .146, s * .57, .625, .39 * i, milk, 0, Math.PI / 4);
  }
  b.rounded(1.28, .16, 1.79, .075, 0, 1.665, 0, color);
  for (let i = -2; i <= 2; i++) b.box(1.26, .095, .155, 0, 1.704, i * .34, milk);
  return b;
}

function bus(color: string, trim: string) {
  const b = new Toy();
  b.rounded(1.36, 1.28, 2.66, .17, 0, .98, 0, color);
  b.rounded(1.406, .15, 2.71, .072, 0, .885, 0, milk);
  b.rounded(1.37, .186, 2.68, .09, 0, 1.617, 0, trim);
  for (const s of sides) {
    b.rounded(1.32, .13, .16, .06, 0, .45, s * 1.328, ink);
    b.rounded(1.11, .456, .059, .03, 0, 1.24, s * 1.32, glass);
    b.box(.055, .456, .035, 0, 1.24, s * 1.352, milk);
    for (const z of [-.875, -.295, .285, .865]) {
      b.rounded(.083, .46, .51, .04, s * .657, 1.24, z, glass);
      b.box(.012, .33, .048, s * .701, 1.24, z - .075, "#679db0", 0, -.36);
    }
    b.box(.04, .09, 2.36, s * .68, .66, 0, trim);
    b.oval(.445 * s, .679, 1.324, .136, .134, .061, milk);
    b.oval(.453 * s, .683, 1.37, .075, .083, .043, ink);
    b.oval(.448 * s, .712, 1.408, .021, .02, .017, milk);
    b.oval(.492 * s, .651, -1.324, .077, .112, .038, red);
    b.oval(.44 * s, 1.701, .97, .135, .135, .097, trim);
    b.oval(.44 * s, 1.727, 1.022, .079, .082, .06, "#ffba89");
  }
  b.add(new THREE.TorusGeometry(.14, .018, 6, 12, Math.PI), 0, .721, 1.337, ink, Math.PI);
  b.oval(0, .742, 1.335, .066, .042, .027, ink);
  b.rounded(.54, .155, .12, .04, 0, 1.591, 1.305, milk);
  for (const i of [-1, 0, 1]) b.box(.071, .071, .028, i * .135, 1.59, 1.37, trim, Math.PI / 4);
  return b;
}

// Both wheels on an axle roll as one mesh. The off-centre pin shows the rotation.
function axle() {
  const b = new Toy();
  for (const s of sides) {
    const wheel = (r: number, x: number, depth: number, color: string) =>
      b.add(new THREE.CylinderGeometry(r, r, depth, 16), s * x, 0, 0, color, Math.PI / 2);
    wheel(radius, .612, .187, ink);
    wheel(.208, .707, .03, red);
    for (let i = 0; i < 4; i++) b.box(.027, .36, .037, s * .72, 0, 0, milk, 0, i * Math.PI / 4);
    wheel(.108, .734, .044, gold);
    b.oval(s * .756, .055, 0, .017, .026, .026, ink);
  }
  return b.finish(new THREE.Group());
}

// Feathered ground shadow with a darker patch under each tyre. Bake the falloff
// into the vertices so all five shadows travel in a single draw.
function contactShadow(wheelbase: number) {
  const geometry = new THREE.PlaneGeometry(2.16, wheelbase + 1.8, 18, 24);
  const points = geometry.getAttribute("position");
  const colors = [];
  for (let i = 0; i < points.count; i++) {
    const x = Math.abs(points.getX(i)), z = Math.abs(points.getY(i));
    const d = (x / 1.08) ** 4 + (z / (wheelbase / 2 + .9)) ** 4;
    const tyre = Math.exp(-32 * ((x - .61) ** 2 + (z - wheelbase / 2) ** 2));
    colors.push(1, 1, 1, .24 * Math.max(0, 1 - d) + .29 * tyre);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  const shadow = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: "#2d1913", vertexColors: true, transparent: true, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .031;
  return shadow;
}

function fleet() {
  const wheels = axle();
  function model(name: string, body: Toy, wheelbase: number) {
    const group = new THREE.Group();
    group.name = name;
    group.scale.setScalar(scale);
    body.finish(group).material.roughness = .51;
    group.add(contactShadow(wheelbase));
    for (const s of sides) {
      const pair = wheels.clone();
      pair.name = "axle";
      pair.position.set(0, radius, s * wheelbase / 2);
      group.add(pair);
    }
    return group;
  }
  return {
    train: [model("toy-locomotive", engine(), 1.55), model("toy-coach", coach(gold, true), 1), model("toy-coach", coach("#32af91", false), 1)],
    yellow: [model("toy-bus", bus(gold, "#d33331"), 1.62)],
    mint: [model("toy-bus", bus("#42bca6", "#1665ae"), 1.62)],
  };
}

// Follow the open centre of the Corso, widening around the fountain and statue.
// The southern bend comes out through the sea gate just behind Luca on the quay.
function parade() {
  const east = [[2.2, 50.1], [3.1, 48], [3.1, 42], [3.7, 36], [5.4, 31], [5.6, 27],
    [4.8, 22], [2.6, 13], [2.6, 5], [2.6, -60], [2.6, -70], [4.8, -80],
    [5.7, -90], [5.2, -95], [3.1, -98]];
  const west = east.slice().reverse().map(([x, z]) => [z === 36 ? -2.75 : z === 27 ? -5.1 : z === 22 ? -4.12 : -x, z]);
  return [[0, 51], ...east, [0, -99], ...west].map(([x, z]) => new THREE.Vector3(x, 0, z));
}

// A local service along each winding lane, returning across the same bridge.
function laneLoop(lane: number) {
  const points: THREE.Vector3[] = [];
  for (const s of sides) {
    for (let i = -10; i <= 10; i++) {
      const { x, z } = lanePoint(lane, 12 * i * s);
      points.push(new THREE.Vector3(x, 0, z + s * 2));
    }
    for (const [dx, dz] of [[1.42, 1.42], [2, 0], [1.42, -1.42]]) {
      const { x, z } = lanePoint(lane, 120 * s);
      points.push(new THREE.Vector3(x + dx * s, 0, z + dz * s));
    }
  }
  return points;
}

export function addToyRoads(scene: THREE.Scene, life: CityLife) {
  const models = fleet();
  const drawbar = new THREE.Mesh(new THREE.BoxGeometry(.095, .095, 1), new THREE.MeshStandardMaterial({ color: ink }));
  const create = (type: keyof typeof models) => {
    const cars = models[type].map((model, i) => {
      const body = model.clone(), bar = i ? drawbar.clone() : null;
      body.traverse(o => { o.raycast = () => {}; });
      scene.add(body);
      if (bar) {
        bar.raycast = () => {};
        scene.add(bar);
      }
      return { body, bar, axles: body.children.filter(o => o.name === "axle") };
    });
    return cars;
  };
  function run(points: THREE.Vector3[], types: (keyof typeof models)[], speed: number, start: number) {
    const path = new THREE.CatmullRomCurve3(points, true);
    path.arcLengthDivisions = points.length * 12;
    const length = path.getLength();
    const bounds = new THREE.Sphere().setFromPoints(points);
    const service = types.map(create);
    let distance = start, first = true;
    const tangent = new THREE.Vector3();
    life.add({ x: bounds.center.x, z: bounds.center.z, reach: bounds.radius + 110, follow: true, update: (_, dt, camera) => {
      const viewer = first ? ENTRY : camera;
      first = false;
      distance += speed * dt;
      let moved = false;
      service.forEach((cars, index) => {
        cars.forEach(({ body, bar, axles }, i) => {
          // Each coach takes the actual path of the locomotive instead of pivoting as a rigid train.
          const along = distance + index * length / service.length - [0, 2.26, 4.24][i];
          const u = THREE.MathUtils.euclideanModulo(along, length) / length;
          path.getPointAt(u, body.position);
          body.position.y = .001;
          const show = (body.position.x - viewer.x) ** 2 + (body.position.z - viewer.z) ** 2 < 100 ** 2;
          moved ||= body.visible !== show || (show && dt > 0);
          body.visible = show;
          if (bar) bar.visible = show;
          if (!show) return;
          path.getTangentAt(u, tangent);
          body.rotation.y = Math.atan2(tangent.x, tangent.z);
          for (const axle of axles) axle.rotation.x = distance / (scale * radius);
          if (bar) {
            const prev = cars[i - 1].body.position;
            bar.position.lerpVectors(body.position, prev, .5);
            bar.position.y = .38;
            bar.scale.z = body.position.distanceTo(prev);
            bar.rotation.y = Math.atan2(prev.x - body.position.x, prev.z - body.position.z);
          }
        });
      });
      return moved;
    } });
  }

  run(parade(), ["train", "yellow", "mint", "train", "yellow", "mint"], 3.75, .65);
  for (let lane = 0; lane < LANE_COUNT; lane++) {
    const vehicles: (keyof typeof models)[] = lane % 2 ? ["mint", "yellow"] : ["train", "yellow"];
    run(laneLoop(lane), vehicles, 3.1 + .18 * (lane % 4), 120 + 39 * (lane % 6));
  }
}
