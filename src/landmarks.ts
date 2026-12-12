import * as THREE from "three";
import type { Masonry } from "./masonry";

const ivory = "#f8ecd0", gold = "#e3a54a", sea = "#226c72", wood = "#623f37";
export const LANDMARK_WALL = .6;
export const landmarks = {
  townHall:  { height: 10,  roof: "tiles", wall: "#dda447", trim: "#214765", lining: "#f4dfb9" },
  inn:       { height: 8.5, roof: "open",  wall: "#db7257", trim: "#257462", lining: "#f8d1ae" },
  palazzo:   { height: 11,  roof: "flat",  wall: "#ba819b", trim: "#784055", lining: "#f2d7ce" },
  guildhall: { height: 10,  roof: "tiles", wall: "#69a390", trim: wood,      lining: "#d7e4cf" },
  cathedral: { height: 14,  roof: "flat",  wall: ivory,     trim: sea,       lining: "#ece3cb" },
  cistern:   { height: 7,   roof: "flat",  wall: "#49799c", trim: "#143e61", lining: "#c4dbdd" },
} as const;
export type Landmark = keyof typeof landmarks;

// All fronts face local +Z, with the outside of the wall at zero and the door on axis.
function arch(m: Masonry, x: number, y: number, z: number, r: number, h: number, color: string) {
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(-r, h - r);
  shape.absarc(0, h - r, r, Math.PI, 0, true);
  shape.lineTo(r, 0);
  m.add(new THREE.ExtrudeGeometry(shape, { depth: .08, bevelEnabled: false, curveSegments: 6 }), x, y, z, color);
}

function roundWindow(m: Masonry, x: number, y: number, r: number, h: number, glass: string, z = -.01) {
  arch(m, x, y, z, r + .19, h + .2, ivory);
  arch(m, x, y, z + .08, r, h, glass);
  m.box(.09, h, .08, x, y + h / 2, z + .18, ivory);
  m.box(r * 2, .1, .08, x, y + h - r, z + .19, ivory);
  m.box(2 * r + .7, .2, .44, x, y, z + .1, ivory);
}

function pediment(m: Masonry, y: number, half: number, rise: number, face: string, edge: string) {
  const gable = new THREE.Shape();
  gable.moveTo(-half, 0); gable.lineTo(0, rise); gable.lineTo(half, 0);
  m.add(new THREE.ExtrudeGeometry(gable, { depth: 1.4, bevelEnabled: false }), 0, y, -1.12, face);
  for (const side of [-1, 1]) {
    m.box(Math.hypot(half, rise) + .5, .28, 1.75, side * half / 2, y + rise / 2, -.36, edge, -side * Math.atan(rise / half));
  }
}

function townHall(m: Masonry, rear: number) {
  const blue = landmarks.townHall.trim;
  // Clock pavilion above the covered walk.
  m.box(6.3, 3.8, 4, 0, 11.8, -1.8, blue);
  m.box(6.8, .28, 4.5, 0, 13.7, -1.8, ivory);
  pediment(m, 13.8, 3.45, 1.65, blue, gold);
  m.add(new THREE.CircleGeometry(1.49, 32), 0, 11.78, .23, ivory);
  m.add(new THREE.TorusGeometry(1.49, .12, 6, 32), 0, 11.78, .26, gold);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    m.box(.09, .24, .04, -1.22 * Math.sin(a), 11.78 + 1.22 * Math.cos(a), .26, blue, a);
  }
  m.box(.8, .12, .05, -.34, 11.98, .3, blue, -.52);
  m.box(1.13, .1, .05, .46, 12.05, .31, blue, .52);
  for (const side of [-1, 1]) for (const x of [5.4, 8.6, 11.8]) {
    m.box(2.32, 2.48, .18, side * x, 7.83, .09, ivory);
    m.box(1.83, 2.1, .12, side * x, 7.83, .22, blue);
    for (const dx of [-.44, .44]) m.box(.11, 2.1, .11, side * x + dx, 7.83, .3, gold);
  }
  for (let i = -5; i <= 5; i++) {
    m.box(1.7, 2.5, .15, i * 2.45, 8, rear, blue);
    m.box(.73, .73, .08, i * 2.45, 8, rear + .1, gold, Math.PI / 4);
  }
}

function inn(m: Masonry, depth: number) {
  // Canvas shades and flower boxes over the arcades. The courtyard has strings of warm lights.
  for (const x of [-10.4, -5.85, 5.85, 10.4]) {
    for (let i = -3; i <= 3; i++) {
      const xx = x + i * .54, stripe = i % 2 ? landmarks.inn.trim : ivory;
      m.box(.54, .08, 1.67, xx, 7.79, .74, stripe, 0, .4);
      m.box(.54, .3, .08, xx, 7.32, 1.5, stripe);
      m.add(new THREE.DodecahedronGeometry(.36), xx, 6.82, .4, "#447745");
      m.add(new THREE.IcosahedronGeometry(.21), xx, 6.91 - (i % 2) * .11, .68, i % 2 ? "#c62d65" : "#ffad72");
    }
    m.box(3.75, .34, .72, x, 6.5, .33, wood);
  }
  for (const z of [-7, -depth + 6]) {
    const points = Array.from({ length: 17 }, (_, i) => new THREE.Vector3((i - 8) * 1.75, 5.3 + .038 * (i - 8) ** 2, z));
    m.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 16, .032, 4), 0, 0, 0, wood);
    for (const p of points.slice(1, -1)) m.add(new THREE.SphereGeometry(.17, 7, 5), p.x, p.y - .16, p.z, "#ffca62");
  }
}

function palazzo(m: Masonry, height: number, rear: number) {
  const wine = landmarks.palazzo.trim;
  pediment(m, height, 5.5, 2.4, ivory, wine);
  m.add(new THREE.CircleGeometry(.78, 16), 0, height + .89, .31, gold);
  for (let i = -4; i <= 4; i++) roundWindow(m, i * 3.86, 6.9, 1.12, 3.05, wine, rear);
  for (const side of [-1, 1]) {
    m.box(.6, height, .54, side * 4.6, height / 2, .17, ivory);
    for (const y of [.4, height - .65]) m.box(1.07, .59, .78, side * 4.6, y, .18, ivory);
  }
  // Paired piano nobile windows with carved stone balustrades.
  for (const side of [-1, 1]) for (const bay of [8, 14.45]) {
    const x = side * bay;
    for (const dx of [-1.07, 1.07]) {
      roundWindow(m, x + dx, 4.5, .83, 4.55, wine);
      m.box(1.42, 2.15, .11, x + dx, 2.18, .05, wine);
      m.box(1.13, 1.89, .09, x + dx, 2.18, .14, "#efba8d");
    }
    m.box(5.18, .22, 1.45, x, 4.45, .65, ivory);
    m.box(5.18, .22, .32, x, 5.48, 1.16, ivory);
    for (let i = -5; i <= 5; i++) m.add(new THREE.CylinderGeometry(.115, .17, .95, 6), x + i * .45, 4.97, 1.16, ivory);
    m.box(1, .6, 1.12, x, height + .29, -.17, ivory);
    m.add(new THREE.SphereGeometry(.47, 10, 7), x, height + .99, -.17, gold);
  }
}

function guildhall(m: Masonry, height: number, rear: number) {
  const red = "#a33432";
  pediment(m, height, 6.2, 3.8, wood, gold);
  // The guild's brass cog above the door and a pennant on each timber bay.
  for (const [y, z] of [[height + 1.52, .42], [8.1, rear + .14]]) {
    m.add(new THREE.TorusGeometry(1.05, .25, 6, 20), 0, y, z, gold);
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5;
      m.box(.35, .43, .27, -1.34 * Math.sin(a), y + 1.34 * Math.cos(a), z, gold, a);
    }
    for (let i = 0; i < 3; i++) m.box(2, .14, .17, 0, y, z, gold, i * Math.PI / 3);
  }
  for (const side of [-1, 1]) {
    for (const x of [4, 8, 12, 16]) m.box(.28, 3.6, .26, side * x, 8.2, rear, wood);
    for (const x of [6, 10, 14]) m.box(.26, 5.17, .22, side * x, 8.2, rear, wood, side * .84);
    for (const x of [4.5, 9.2, 13.9, 17.5]) m.box(.36, height, .32, side * x, height / 2, .11, wood);
    for (const x of [6.85, 15.7]) {
      m.box(3.05, .13, .16, side * x, 8.5, .28, gold);
      m.box(2.52, 4.2, .1, side * x, 6.35, .21, red);
      m.box(1.78, 1.78, .09, side * x, 4.25, .2, red, Math.PI / 4);
      m.box(1.3, 1.3, .1, side * x, 6.25, .31, gold, Math.PI / 4);
      m.box(.72, .72, .1, side * x, 6.25, .38, red, Math.PI / 4);
    }
    for (const dir of [-1, 1]) m.box(.27, 10.35, .3, side * 11.55, 4.9, .1, wood, dir * .43);
  }
}

function rose(m: Masonry, y: number, z: number) {
  m.add(new THREE.CircleGeometry(2.64, 36), 0, y, z, "#223655");
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const petal = new THREE.CircleGeometry(1, 12).scale(.32, .84, 1);
    m.add(petal, -1.57 * Math.sin(a), y + 1.57 * Math.cos(a), z + .04, i % 2 ? "#62c9cd" : "#db7378", a);
    const spoke = a + Math.PI / 12;
    m.box(.08, 2.1, .12, -1.5 * Math.sin(spoke), y + 1.5 * Math.cos(spoke), z + .08, ivory, spoke);
  }
  for (const r of [.59, 2.56, 2.94]) m.add(new THREE.TorusGeometry(r, .12, 6, 36), 0, y, z + .1, r === 2.56 ? ivory : gold);
  m.add(new THREE.CircleGeometry(.55, 16), 0, y, z + .09, gold);
}

function cathedral(m: Masonry, height: number, rear: number, center: number) {
  pediment(m, height, 7.3, 3.35, ivory, sea);
  rose(m, 11.12, .52);
  rose(m, 9.88, rear + .1);
  // Fluted copper dome and a matching gilt surround for the nave's oculus.
  for (let i = 0; i < 6; i++) {
    m.add(new THREE.TorusGeometry(9.4, .11, 5, 24, Math.PI), 0, 18.3, center, gold, 0, 0, i * Math.PI / 6);
  }
  m.add(new THREE.TorusGeometry(4.52, .17, 6, 36), 0, height - .12, center, gold, 0, Math.PI / 2);
  for (const side of [-1, 1]) {
    for (const y of [1.2, 4.32, 12.84]) m.box(16.5, .37, .18, side * 11.86, y, .08, sea);
    for (const x of [5, 13, 19.45]) m.box(.58, height, .6, side * x, height / 2, .17, sea);
    for (const x of [6.8, 9, 11.2]) roundWindow(m, side * x, 4.65, .78, 6.85, "#2b5979");
    const tower = side * 16;
    m.add(new THREE.CircleGeometry(1.87, 24), tower, 8.53, .11, sea);
    for (const a of [0, Math.PI / 4]) m.box(1.92, 1.92, .12, tower, 8.53, .2, ivory, a);
    m.add(new THREE.CircleGeometry(.68, 16), tower, 8.53, .28, gold);
    for (const y of [14.45, 16.45, 21.55]) m.box(5.56, .47, 5.56, tower, y, -2.6, sea);
    for (const dx of [-1, 1]) roundWindow(m, tower + dx, 17.15, .68, 3.54, "#20374a", -.05);
    m.add(new THREE.SphereGeometry(.38, 10, 6), tower, 26.08, -2.6, gold);
  }
  // Vault ribs run over the nave between the existing columns.
  for (const x of [-12, 12]) for (const z of [center - 8, center, center + 8]) {
    const arch = new THREE.TorusGeometry(4, .31, 6, 16, Math.PI).scale(1, .59, 1);
    m.add(arch, x, 11.49, z, sea, 0, 0, Math.PI / 2);
  }
}

function cistern(m: Masonry, center: number) {
  // Turquoise and cobalt tiles continue from the portal to the pool.
  for (const side of [-1, 1]) {
    for (const x of [-4, 4]) {
      const vault = new THREE.TorusGeometry(4, .29, 6, 16, Math.PI).scale(1, .31, 1);
      m.add(vault, x, 5.72, center + side * 6, "#50999e");
    }
    for (const x of [6.4, 10.7, 14.8]) {
      roundWindow(m, side * x, 1, 1.18, 4.1, "#16374c");
      m.box(1.08, 1.08, .16, side * x, 2.55, .22, "#4abdbb", Math.PI / 4);
    }
    for (let i = 0; i < 20; i++) {
      const tile = i % 2 ? ivory : "#31b6ad";
      m.box(.42, .42, .12, side * (3.93 + i * .62), 6.28, .05, tile, Math.PI / 4);
      m.box(.47, .06, .34, (i - 9.5) * .5, .31, center + side * 3.1, tile);
    }
  }
}

// The market, park and approaches to the Old Town look onto the side walls.
function sideWalls(m: Masonry, name: Landmark, width: number, depth: number, center: number) {
  const { height, trim } = landmarks[name];
  const vaulted = name === "cathedral" || name === "palazzo" || name === "cistern";
  const count = name === "cathedral" ? 7 : 5;
  const sill = height * .47, rise = height * .28;
  for (const side of [-1, 1]) {
    const x = side * (width / 2 + LANDMARK_WALL);
    m.box(.46, .32, depth + 1.48, x, height - .18, center, trim);
    m.box(.32, .19, depth + 1.48, x, sill - .11, center, ivory);
    for (let i = 0; i < count; i++) {
      const z = center + ((i + .5) / count - .5) * depth;
      if (name === "guildhall") {
        for (const angle of [-.63, .63]) m.box(.22, 6.35, .29, x, height * .7, z, trim, 0, angle);
        m.box(.38, height, .32, x, height / 2, z - depth / count / 2, trim);
      } else {
        m.box(.18, rise + .2, 2.18, x, sill + rise / 2, z, ivory);
        m.box(.1, rise, 1.82, x + side * .1, sill + rise / 2, z, trim);
        if (vaulted) {
          for (const [r, offset, color] of [[1.09, .08, ivory], [.91, .14, trim]] as const)
            m.add(new THREE.CircleGeometry(r, 16, 0, Math.PI), x + side * offset, sill + rise, z, color, 0, 0, side * Math.PI / 2);
        }
        m.box(.08, rise, .1, x + side * .17, sill + rise / 2, z, ivory);
        m.box(.1, .12, 1.92, x + side * .18, sill + rise - .15, z, ivory);
      }
    }
  }
}

export function decorateLandmark(m: Masonry, name: Landmark, width: number, depth: number, doorWidth: number) {
  const { height, trim, lining } = landmarks[name];
  const rear = -depth - LANDMARK_WALL, center = rear + depth / 2;
  sideWalls(m, name, width, depth, center);
  // Pale wall linings keep the paintings' transparent text panels readable.
  m.box(width, 6.4, .08, 0, 3.2, rear, lining);
  m.box(width, .19, .18, 0, 6.42, rear, trim);
  for (const side of [-1, 1]) {
    m.box(.08, 6.4, depth, side * width / 2, 3.2, center, lining);
    m.box(.18, .19, depth, side * width / 2, 6.42, center, trim);
    if (name === "townHall" || name === "inn") {
      m.box((width - doorWidth) / 2, 5.77, .08, side * (width + doorWidth) / 4, 2.885, 0, lining);
    }
    const post = side * (doorWidth / 2 + .34);
    m.box(.63, 4.6, .26, post, 2.3, .08, trim);
    m.box(.91, .35, .36, post, 4.42, .08, ivory);
    m.box(.88, .49, .32, post, .245, .08, ivory);
    m.box(.61, height, .68, side * (width / 2 + .26), height / 2, -.27, trim);
  }
  m.box(width + 1.7, .26, 1.1, 0, height - .14, -.16, trim);
  m.box(width + 1.48, .14, .81, 0, height - .4, -.14, ivory);
  if (name === "townHall" || name === "palazzo" || name === "guildhall") {
    const beam = name === "palazzo" ? gold : trim;
    for (let x = 3; x < width / 2; x += 6) for (const side of [-1, 1]) {
      m.box(.2, .3, depth, x * side, height - .15, center, beam);
    }
    for (let z = 3; z < depth / 2; z += 6) for (const side of [-1, 1]) {
      m.box(width, .32, .2, 0, height - .16, center + z * side, beam);
    }
  }
  // Inlaid borders frame the central aisle without adding any steps or barriers.
  if (name !== "inn" && name !== "cistern") {
    if (name === "cathedral") m.box(4.85, .01, depth - 2, 0, .013, center, "#9c343b");
    for (const side of [-1, 1]) {
      m.box(.28, .012, depth - 2, side * 2.52, .016, center, trim);
      m.box(.08, .012, depth - 2, side * 2.24, .019, center, gold);
    }
  }
  switch (name) {
    case "townHall": townHall(m, rear); break;
    case "inn": inn(m, depth); break;
    case "palazzo": palazzo(m, height, rear); break;
    case "guildhall": guildhall(m, height, rear); break;
    case "cathedral": cathedral(m, height, rear, center); break;
    case "cistern": cistern(m, center); break;
  }
}
