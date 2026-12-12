import * as THREE from "three";
import { CITY, LANE_ZS, MARKET_CENTER } from "./layout";
import { Masonry } from "./masonry";

const gold = "#ffb637", red = "#ce1430", evergreen = ["#114939", "#226749", "#347c4c"];
const tau = Math.PI * 2;

// Keep the walking clearance and the model in agreement, including the parcels at the base.
export const holidayTrees = [
  { x: -8.6, z: 24.5, scale: 1 },
  { x: 12.2, z: 33, scale: .66 },
  { x: 49, z: -29, scale: .72 },
  { x: -13.5, z: -92, scale: 1.36 },
  { x: 14, z: -159, scale: .84 },
];

function bow(b: Masonry, x: number, y: number, z: number, size: number, color = red) {
  for (const side of [-1, 1]) {
    const tail = new THREE.Shape();
    tail.moveTo(0, 0);
    tail.lineTo(side * .18, -.92);
    tail.lineTo(side * .37, -.73);
    tail.lineTo(side * .62, -.82);
    tail.lineTo(side * .25, 0);
    const strip = new THREE.ExtrudeGeometry(tail, { bevelEnabled: false, depth: .08 });
    b.add(strip.scale(size, size, size), x, y, z, color);
    const loop = new THREE.CylinderGeometry(.37, .13, .72, 12).scale(size, size, .65 * size);
    b.add(loop, x + side * .4 * size, y + .08 * size, z + .12 * size, color, -side * 1.34);
  }
  b.add(new THREE.SphereGeometry(.235 * size, 10, 6), x, y, z + .24 * size, gold);
}

// A ring of overlapping sprays of holly, with berries, gilded fruit and a ribbon.
export function wreath(b: Masonry, x: number, y: number, z: number, radius: number, ribbon = red) {
  for (let i = 0; i < 24; i++) {
    const a = i * tau / 24, px = Math.sin(a) * radius, py = Math.cos(a) * radius;
    const leaf = new THREE.IcosahedronGeometry(radius).scale(.36, .285, .24);
    b.add(leaf, x + px, y + py, z, evergreen[i % 3], .48 - a);
    if (i % 2 === 0) {
      const r = i % 4 ? 1.06 : .94;
      b.add(new THREE.IcosahedronGeometry(.119 * radius), x + px * r, y + py * r, z + .21 * radius, i % 4 ? gold : "#ff2442");
    }
  }
  bow(b, x, y + radius, z + .22 * radius, .88 * radius, ribbon);
}

// Warm bulbs, with one batch of soft halos per string after dusk. No point
// lights, per-bulb draw calls or ray hits over artwork behind the glow.
class Trimmings {
  solid = new Masonry();
  lit = new Masonry();
  lights: THREE.Vector3[] = [];

  bulb(p: THREE.Vector3, r: number, color = "#ffeab0") {
    this.lit.add(new THREE.IcosahedronGeometry(r), p.x, p.y, p.z, color);
    this.lights.push(p);
  }

  finish(halo: THREE.PointsMaterial, name: string) {
    const group = new THREE.Group();
    group.name = name;
    this.solid.finish(group);
    const lamps = this.lit.finish(group);
    lamps.receiveShadow = false;
    lamps.material.emissive.set("#ffaf3b");
    lamps.material.emissiveIntensity = .85;
    const glow = new THREE.Points(new THREE.BufferGeometry().setFromPoints(this.lights), halo);
    glow.name = "fairy-lights";
    group.add(glow);
    return group;
  }
}

// Each point of the foil star has a raised spine and two differently lit facets.
function star(b: Masonry, x: number, y: number, z: number, r: number) {
  const vertices: number[] = [];
  const edge = (i: number) => {
    const a = i * tau / 10, d = (i % 2 ? .46 : 1) * r;
    return [Math.sin(a) * d, Math.cos(a) * d, 0];
  };
  for (let i = 0; i < 10; i++) {
    vertices.push(0, 0, r * .32, ...edge(i + 1), ...edge(i), 0, 0, -r * .32, ...edge(i), ...edge(i + 1));
  }
  const facets = new THREE.BufferGeometry();
  facets.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  b.add(facets, x, y, z, gold);
}

function cord(b: Masonry, points: THREE.Vector3[], r: number, color: string, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  b.add(new THREE.TubeGeometry(curve, points.length * 2, r, 5, closed), 0, 0, 0, color);
}

function swag(halo: THREE.PointsMaterial) {
  const t = new Trimmings(), b = t.solid;
  for (const side of [-1, 1]) {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 32; i++) {
      const f = i / 32, x = side * 5.55 * f, y = -2.7 * f * (1 - f);
      points.push(new THREE.Vector3(x, y, 0));
      b.add(new THREE.DodecahedronGeometry(.24).scale(1.3, .88, .85), x, y, 0, evergreen[i % 3], side * (f - .24));
      if (i % 4 === 2) b.add(new THREE.SphereGeometry(.135, 8, 6), x, y - .11, .18, i % 8 === 2 ? red : gold);
      if (i % 2 === 1) t.bulb(new THREE.Vector3(x, y + .055, .21), .065);
    }
    cord(b, points, .155, evergreen[0]);
  }
  bow(b, 0, 0, .25, .91);
  return t.finish(halo, "pine-garland");
}

// Hand-shaped, scalloped skirts. Subtle variations in the tips break up the
// silhouette, and the overlapping tiers leave shadow under each branch.
function boughs(b: Masonry, layer: number, y: number, radius: number, height: number) {
  const count = 48, vertices: number[] = [], indices: number[] = [];
  const profile = [[.02, .1], [.77, .02], [1, 0], [.71, .24], [.38, .55], [.01, 1]];
  profile.forEach(([s, h], ring) => {
    for (let i = 0; i < count; i++) {
      const a = i * tau / count + layer * .45;
      const tip = i % 2 ? .5 + .2 * Math.sin(7 * a) : -.45;
      const r = radius * s * (1 + tip * s * .1);
      vertices.push(Math.sin(a) * r, h * height - s * tip * .24, Math.cos(a) * r);
      if (ring === 0) continue;
      const k = ring * count + i, n = ring * count + (i + 1) % count;
      indices.push(k - count, n - count, k, k, n - count, n);
    }
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  shape.setIndex(indices);
  b.add(shape, 0, y, 0, ["#0d4735", "#176044", "#11543a", "#1a6846", "#165a39", "#29754b"][layer]);
}

function christmasTree(halo: THREE.PointsMaterial) {
  const t = new Trimmings(), b = t.solid;
  b.add(new THREE.CylinderGeometry(.37, .45, 1.85, 12), 0, .93, 0, "#704730");
  b.add(new THREE.CylinderGeometry(1.95, 2, .16, 32), 0, .08, 0, red);
  for (let layer = 0; layer < 6; layer++) {
    const y = 1.28 + layer * .99, r = 2.66 - layer * .37;
    boughs(b, layer, y, r, 2.67 - layer * .14);
    const loops = 10 - layer, count = loops * 5, chain: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const a = tau * i / count + layer * .45;
      const lift = .23 + .15 * Math.cos(tau * i / 5);
      const d = r * (1 - .37 * lift) + .135;
      const p = new THREE.Vector3(Math.sin(a) * d, y + lift, Math.cos(a) * d);
      chain.push(p);
      if (i % 5) {
        t.bulb(p, .068, i % 2 ? "#ffd173" : "#fff7da");
      } else {
        const rad = .194 - layer * .01;
        const color = [red, gold, "#ef2a35", "#ffedbc", "#1598b3"][(i / 5 + layer * 3) % 5];
        // Let each bauble hang beyond the tips of the downward-sweeping branches.
        const x = Math.sin(a) * (r + .1), z = Math.cos(a) * (r + .1);
        cord(b, [p, new THREE.Vector3(x, p.y - .14, z)], .027, gold);
        b.add(new THREE.CylinderGeometry(.052, .066, .1, 8), x, p.y - .13, z, gold);
        b.add(new THREE.SphereGeometry(rad, 10, 7), x, p.y - rad - .15, z, color);
      }
    }
    cord(b, chain, .025, gold, true);
  }
  star(t.lit, 0, 8.53, 0, .77);
  for (let i = 0; i < 7; i++) {
    const a = i * tau / 7, x = Math.sin(a) * 1.38, z = Math.cos(a) * 1.38;
    const w = .67 + .12 * (i % 3), h = .44 + .17 * ((i + 1) % 3);
    const wrap = [red, "#f4bb46", "#187888", "#c32344", "#27704e", "#f1dbbb", "#286f92"][i];
    const tie = i % 3 === 1 ? red : "#ffda73";
    b.box(w, h, w, x, .16 + h / 2, z, wrap, 0, 0, a);
    for (const turn of [0, Math.PI / 2]) b.box(w + .018, h + .025, .135, x, .16 + h / 2, z, tie, 0, 0, a + turn);
    for (const side of [-1, 1]) b.add(new THREE.TorusGeometry(.103, .036, 5, 12), x + side * .104, h + .24, z, tie, side * .3);
  }
  const tree = t.finish(halo, "christmas-tree");
  tree.children[0].castShadow = true;
  return tree;
}

function canopy(halo: THREE.PointsMaterial, width: number, sag: number) {
  const t = new Trimmings(), b = t.solid;
  const path: THREE.Vector3[] = [], steps = Math.round(width / 2) * 4;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps, x = (f - .5) * width, y = -4 * sag * f * (1 - f);
    path.push(new THREE.Vector3(x, y, 0));
    const ornament = i === steps / 2 || i === steps / 4 || i === 3 * steps / 4;
    const length = ornament ? .61 : i % 2 ? .19 : .36;
    b.box(.026, length, .026, x, y - length / 2, 0, "#705638");
    if (ornament) star(t.lit, x, y - length, 0, i === steps / 2 ? .56 : .37);
    else t.bulb(new THREE.Vector3(x, y - length, 0), .098, i % 3 ? "#fff0ae" : "#ff7742");
  }
  cord(b, path, .036, "#26493e");
  return t.finish(halo, "star-canopy");
}

export function buildHolidays(scene: THREE.Scene, haloTexture: THREE.Texture) {
  const halo = new THREE.PointsMaterial({ map: haloTexture, size: .99, opacity: .62, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending });
  halo.visible = false;
  const decorations = new THREE.Group();
  decorations.name = "holiday";
  scene.add(decorations);
  const place = (item: THREE.Group, x: number, y: number, z: number, turn = 0, scale = 1) => {
    const instance = item.clone();
    instance.position.set(x, y, z);
    instance.rotation.y = turn;
    instance.scale.setScalar(scale);
    decorations.add(instance);
  };
  const fir = christmasTree(halo);
  for (const { x, z, scale } of holidayTrees) place(fir, x, 0, z, 0, scale);
  const pine = swag(halo);
  place(pine, 0, 4.77, CITY.wallSouth + 1.57);
  for (const side of [-1, 1]) {
    const banner = new Masonry();
    wreath(banner, 0, 0, 0, 1.05);
    const ring = banner.finish(decorations);
    ring.rotation.y = -side * .63;
    ring.position.set(side * 6.36, 3.9, CITY.wallSouth + 2.53);
    for (const z of [18, 28, 38]) place(pine, side * 17.72, 5.57, z, -side * Math.PI / 2, .9);
  }
  const stars = canopy(halo, 16, 1.24);
  for (const z of [5, -10, -25, -40, -55]) place(stars, 0, 7.15, z);
  const market = canopy(halo, CITY.market.x1 - CITY.market.x0 - 2, 1.4);
  for (const z of [-9, 9]) place(market, MARKET_CENTER.x, 7.69, MARKET_CENTER.z + z);
  const canal = canopy(halo, 13.6, .67);
  for (let z = CITY.canal.z1 - 10; z > CITY.canal.z0; z -= 25) {
    if (!LANE_ZS.some(lz => Math.abs(z - lz) < 8)) place(canal, 0, 3.42, z);
  }
  return halo;
}
