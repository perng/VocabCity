import * as THREE from "three";
import { Masonry } from "./masonry";

type House = {
  plaster: string;
  paint: string;
  height: number;
  roof: "tiles" | "terrace" | "pediment" | "steps";
  bays: number;
  window: "arch" | "shutters" | "canopy";
  sill: "flowers" | "balcony" | "gallery";
};

// Each row runs from Gate Square to Cathedral Square. The two end houses turn
// their windows onto the squares as well as the street.
export const corsoRows: House[][] = [
  [
    { plaster: "#d96b4e", paint: "#136563", height: 11.4, roof: "tiles", bays: 3, window: "shutters", sill: "flowers" },
    { plaster: "#669db9", paint: "#20457e", height: 12.6, roof: "pediment", bays: 4, window: "arch", sill: "gallery" },
    { plaster: "#ecaf43", paint: "#a23747", height: 10.9, roof: "terrace", bays: 2, window: "canopy", sill: "balcony" },
    { plaster: "#82af83", paint: "#215f49", height: 12, roof: "steps", bays: 3, window: "arch", sill: "flowers" },
    { plaster: "#bf7080", paint: "#592c52", height: 11, roof: "tiles", bays: 3, window: "canopy", sill: "gallery" },
    { plaster: "#e2bb7c", paint: "#31517c", height: 12.5, roof: "terrace", bays: 2, window: "shutters", sill: "balcony" },
  ],
  [
    { plaster: "#48a69d", paint: "#184360", height: 12.2, roof: "steps", bays: 2, window: "arch", sill: "balcony" },
    { plaster: "#f5a569", paint: "#994238", height: 11, roof: "tiles", bays: 3, window: "canopy", sill: "flowers" },
    { plaster: "#9682b2", paint: "#413d70", height: 12.4, roof: "terrace", bays: 3, window: "shutters", sill: "gallery" },
    { plaster: "#d45240", paint: "#8d2533", height: 11.3, roof: "pediment", bays: 4, window: "canopy", sill: "balcony" },
    { plaster: "#468ca2", paint: "#164d61", height: 12.8, roof: "steps", bays: 2, window: "shutters", sill: "flowers" },
    { plaster: "#e19836", paint: "#725036", height: 11.5, roof: "tiles", bays: 3, window: "arch", sill: "gallery" },
  ],
];

// Leave space over even the tallest frame ornaments (6.07 m) for an uninterrupted view.
export const arcadeHeight = 6.2;
const stone = "#ffedcf", iron = "#293c42", glass = "#274657";

function balcony(m: Masonry, x: number, y: number, width: number) {
  m.box(width, .18, 1.15, x, y, .54, stone);
  for (const end of [-1, 1]) {
    m.box(.22, .55, .72, x + end * (width / 2 - .35), y - .27, .3, stone, 0, -.6);
    m.box(.07, .09, 1, x + end * width / 2, y + .96, .52, iron);
  }
  const rods = Math.round(width / .36);
  for (let i = 0; i <= rods; i++)
    m.box(.055, .91, .055, x + width * (i / rods - .5), y + .52, 1.02, iron);
  for (const offset of [.74, .96]) m.box(width + .1, .075, .08, x, y + offset, 1.02, iron);
}

function windowBox(m: Masonry, x: number, y: number, paint: string) {
  m.box(2.25, .41, .64, x, y, .39, paint);
  m.box(2.33, .1, .72, x, y + .17, .39, stone);
  for (let i = -2; i <= 2; i++) {
    const dx = x + i * .43;
    m.add(new THREE.DodecahedronGeometry(.32), dx, y + .31, .56, i % 2 ? "#31653c" : "#648234");
    m.add(new THREE.IcosahedronGeometry(.18), dx + .06, y + (i % 2 ? .56 : .38), .79, i % 2 ? "#f54776" : "#ffeaa1");
  }
}

function stripedAwning(m: Masonry, x: number, y: number, paint: string) {
  for (let i = -3; i <= 3; i++) {
    const dx = x + i * .4, color = i % 2 ? paint : stone;
    m.box(.4, .09, 1.46, dx, y, .65, color, 0, .36);
    m.box(.4, .23, .07, dx, y - .34, 1.31, color);
    m.add(new THREE.CircleGeometry(.2, 10, Math.PI, Math.PI), dx, y - .45, 1.34, color);
  }
}

// Elevations use local +Z toward the viewer. Batch the trim, glass, ironwork
// and planting together so extra detail costs one draw call per elevation.
export function corsoElevation(parent: THREE.Object3D, house: House, width: number, x: number, z: number, yaw: number, face: "street" | "end" | "rear") {
  const m = new Masonry();
  const { height, plaster, paint, bays } = house;
  const sill = arcadeHeight + 1;
  const front = face !== "rear";
  const arched = house.window === "arch";
  // Deep cornices, contrasting bands and ceramic lozenges above the columns.
  m.box(width, .52, .46, 0, arcadeHeight, .12, paint);
  m.box(width, .14, .62, 0, arcadeHeight + .29, .13, stone);
  m.box(width, .22, .69, 0, height - .1, .22, stone);
  m.box(width, .13, .42, 0, height - .33, .14, paint);
  if (front) for (let i = -6; i <= 6; i++) {
    m.box(.24, .24, .07, i, arcadeHeight, .37, stone, Math.PI / 4);
    m.box(.1, .1, .08, i, arcadeHeight, .4, plaster, Math.PI / 4);
  }
  // The last bay on each end faces a square. Set the lower windows back
  // under the overhang, on the shorter wall that starts behind the arcade.
  if (face === "end") {
    const inset = Math.sign(x) * Math.cos(yaw) * 1.9;
    for (const dx of [-2.36, 2.36]) {
      const cx = inset + dx;
      m.box(3.15, 3.48, .16, cx, 2.87, -2.07, stone);
      m.box(2.8, 3.1, .14, cx, 2.87, -1.95, paint);
      m.box(3.4, .22, .53, cx, 1.1, -1.91, stone);
      for (const offset of [-.69, .69]) m.box(.09, 3.1, .12, cx + offset, 2.87, -1.85, stone);
      m.box(2.82, .09, .11, cx, 3.67, -1.84, stone);
    }
  }
  if (front && house.sill === "gallery") balcony(m, 0, sill, width - 1.1);
  for (let i = 0; i < bays; i++) {
    const cx = (i - (bays - 1) / 2) * (width - 1.2) / bays;
    const h = height - sill - (arched ? 2.35 : 1.9);
    const top = sill + h;
    m.box(1.94, h + .2, .22, cx, sill + h / 2, .09, stone);
    m.box(1.52, h, .12, cx, sill + h / 2, .18, glass);
    m.box(.08, h, .09, cx, sill + h / 2, .25, stone);
    m.box(1.58, .09, .09, cx, top - .67, .25, stone);
    m.box(2.14, .15, .48, cx, sill, .21, stone);
    if (arched) {
      m.add(new THREE.CircleGeometry(.76, 12, 0, Math.PI), cx, top, .19, glass);
      m.add(new THREE.RingGeometry(.76, .97, 12, 1, 0, Math.PI), cx, top, .2, stone);
      for (const a of [-.74, 0, .74])
        m.box(.055, .76, .06, cx - Math.sin(a) * .38, top + Math.cos(a) * .38, .22, stone, a);
      m.box(1.62, .12, .1, cx, top, .24, stone);
      m.box(.28, .37, .32, cx, top + .87, .16, paint);
    } else if (house.window === "shutters") {
      for (const side of [-1, 1]) {
        const sx = cx + side * 1.31;
        m.box(.69, h, .13, sx, sill + h / 2, .11, paint);
        for (let j = 1; j <= 6; j++) m.box(.6, .09, .09, sx, sill + j * h / 7, .2, paint, 0, .6);
      }
    } else if (front) stripedAwning(m, cx, top + .19, paint);
    if (front && house.sill === "balcony") balcony(m, cx, sill, 2.75);
    if (front && house.sill === "flowers") windowBox(m, cx, sill + .23, paint);
  }
  if (house.roof === "terrace") {
    for (let i = -9; i <= 9; i++) m.box(.21, .91, .34, i * (width - .7) / 18, height + .45, 0, stone);
    m.box(width, .18, .58, 0, height + .94, 0, stone);
  } else if (house.roof === "steps") {
    for (let i = 0; i < 3; i++) {
      m.box(width - i * 4, .61, .49, 0, height + i * .73 + .3, 0, plaster);
      m.box(width - i * 4 + .15, .14, .58, 0, height + i * .73 + .67, 0, stone);
    }
    for (let i = -2; i <= 2; i++) m.box(.31, .31, .1, i * .91, height + 1.76, .25, paint, Math.PI / 4);
  } else if (house.roof === "pediment" && front) {
    const triangle = new THREE.Shape();
    triangle.moveTo(-6, 0); triangle.lineTo(0, 2.5); triangle.lineTo(6, 0); triangle.closePath();
    m.add(new THREE.ExtrudeGeometry(triangle, { depth: .52, bevelEnabled: false }), 0, height, -.28, plaster);
    for (const side of [-1, 1]) m.box(6.7, .23, .75, side * 3, height + 1.25, 0, stone, -side * Math.atan2(2.5, 6));
    m.add(new THREE.CircleGeometry(.51, 24), 0, height + 1, .25, paint);
    m.add(new THREE.TorusGeometry(.56, .1, 6, 24), 0, height + 1, .28, stone);
  }
  const elevation = m.finish(parent);
  elevation.position.set(x, 0, z);
  elevation.rotation.y = yaw;
}
