import * as THREE from "three";
import { houseStyle, ROOT_ROOM, ROOT_START } from "./layout";
import { Masonry } from "./masonry";
import { wreath } from "./holiday";

// Limewash, painted wood, glazed tile, roof and flowers. Cool and warm houses
// alternate along the street, even though shops and courtyards face each other.
const palettes = [
  ["#36999c", "#174d63", "#f6b642", "#ad4932", "#e94361"],
  ["#dc724e", "#313e65", "#ffcc6c", "#673843", "#ea5278"],
  ["#7191bd", "#342e59", "#ef9464", "#384c6a", "#ffd767"],
  ["#ecac37", "#206358", "#c14232", "#aa462d", "#ff7056"],
  ["#a47eae", "#50354f", "#e9b75d", "#454261", "#ffe5a2"],
  ["#84ae69", "#314e43", "#ffc651", "#85412e", "#df4060"],
  ["#d75566", "#702743", "#ffa65c", "#65343a", "#ffc36c"],
  ["#4677b1", "#153d69", "#74cbbe", "#914737", "#fa794b"],
  ["#db8864", "#704039", "#87c8a3", "#3c6961", "#eb3760"],
  ["#6aaba0", "#214f47", "#f78a50", "#375656", "#ffcc46"],
  ["#be6137", "#51314c", "#f5b84c", "#813727", "#ff9ea1"],
  ["#7473ad", "#333456", "#e49a56", "#503953", "#fff2b6"],
];
const crowns = ["fan", "pediment", "terrace", "pergola", "steps"] as const;
const bays = ["garden", "awning", "balcony", "roundel", "lattice"] as const;
const stone = "#ffedc5", iron = "#303e42", glass = "#324559";
const { width, depth } = ROOT_ROOM;
const front = depth / 2, edge = width / 2;

export function townhouseDesign(room: number) {
  const shop = houseStyle(room) === "shop";
  // Deal out each combination once per side before reusing any. Stagger the
  // two sides and rotate details with the palette to avoid runs of one style.
  const plot = Math.floor((room - ROOT_START) / 2) + (shop ? 6 : 0);
  const paint = plot % palettes.length, round = Math.floor(plot / palettes.length);
  const [facade, wood, tile, roof, bloom] = palettes[paint];
  const crown = crowns[(paint + 2 * round) % crowns.length];
  const bay = bays[(2 * paint + Math.floor(round / crowns.length) + (shop ? 1 : 0)) % bays.length];
  const height = (shop ? ROOT_ROOM.height + .65 : 6.8) + ((paint + round) % 3) * .44;
  const plaster = "#" + new THREE.Color(facade).lerp(new THREE.Color("#fff4de"), .72).getHexString();
  return { shop, height, crown, bay, facade, plaster, wood, tile, roof, bloom };
}
type Design = ReturnType<typeof townhouseDesign>;

function relief(b: Masonry, shape: THREE.Shape, depth: number, x: number, y: number, z: number, color: string) {
  b.add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 }), x, y, z, color);
}

function flowers(b: Masonry, x: number, y: number, z: number, d: Design) {
  b.box(1.94, .34, .44, x, y, z, d.roof);
  b.box(2.04, .1, .49, x, y + .15, z, stone);
  for (let i = -3; i <= 3; i++) {
    const px = x + i * .26, py = y + .36 + Math.cos(i * 4) * .06;
    b.add(new THREE.DodecahedronGeometry(.25), px, py, z, i % 2 ? "#487042" : "#749740");
    b.add(new THREE.IcosahedronGeometry(.14), px, py + .12, z + .16, i % 3 ? d.bloom : stone);
  }
}

// Each bay sits on the solid wall to one side of the broad entrance.
function windowBay(b: Masonry, x: number, d: Design) {
  const { bay, wood, tile } = d;
  const z = front + .2;
  if (bay === "roundel") {
    for (const [radius, dz, color] of [[1.17, 0, stone], [1.03, .07, wood], [.86, .13, glass]] as const)
      b.add(new THREE.CylinderGeometry(radius, radius, .12, 32), x, 3.65, z + dz, color, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) b.box(.06, 1.77, .08, x, 3.65, z + .21, tile, i * Math.PI / 6);
    b.add(new THREE.TorusGeometry(.39, .055, 6, 24), x, 3.65, z + .25, stone);
    flowers(b, x, 1.65, z + .21, d);
    return;
  }
  const arch = bay === "garden" || bay === "balcony";
  b.box(1.83, 2.6, .13, x, 3.1, z, stone);
  b.box(1.52, 2.32, .08, x, 3.1, z + .08, glass);
  if (arch) {
    for (const [r, dz, color] of [[.915, 0, stone], [.76, .08, glass]] as const)
      b.add(new THREE.CylinderGeometry(r, r, .12, 24, 1, false, Math.PI / 2, Math.PI), x, 4.25, z + dz, color, 0, Math.PI / 2, 0);
  }
  b.box(.085, arch ? 3.02 : 2.4, .1, x, arch ? 3.45 : 3.1, z + .16, stone);
  for (const y of arch ? [3.15, 4.25] : [3.27]) b.box(1.58, .08, .09, x, y, z + .17, stone);
  b.box(2.13, .16, .42, x, 1.77, z + .06, stone);
  if (bay === "balcony") {
    b.box(2.46, .18, .95, x, 1.6, z + .33, wood);
    for (let i = -5; i <= 5; i++) b.box(.06, .84, .07, x + i * .22, 2.1, z + .75, iron);
    for (const s of [-1, 1]) b.box(.08, .09, .72, x + s * 1.1, 2.54, z + .41, iron);
    b.box(2.36, .1, .11, x, 2.54, z + .75, iron);
    for (const i of [-1, 0, 1]) b.box(.37, .37, .08, x + i * .66, 2.1, z + .78, tile, Math.PI / 4);
  } else if (bay === "awning") {
    for (let i = -3; i <= 3; i++) {
      const color = i % 2 ? wood : stone;
      b.box(.36, .12, 1.35, x + i * .36, 4.55, z + .49, color, 0, .42);
      b.box(.36, .24, .1, x + i * .36, 4.17, z + 1.06, color);
      b.add(new THREE.CircleGeometry(.18, 12), x + i * .36, 4.07, z + 1.08, color);
    }
  } else if (bay === "lattice") {
    b.box(2.2, .26, .58, x, 4.49, z + .11, wood);
    for (let i = -3; i <= 3; i++) b.box(.06, 2.38, .06, x + i * .22, 3.1, z + .22, tile);
    for (let i = -2; i <= 2; i++) b.box(1.54, .06, .07, x, 3.1 + i * .44, z + .23, tile);
    flowers(b, x, 1.57, z + .22, d);
  } else {
    for (const s of [-1, 1]) {
      b.box(.4, 2.45, .1, x + s * 1.09, 3.08, z + .03, wood);
      for (const y of [2.2, 3.92]) b.box(.43, .08, .07, x + s * 1.09, y, z + .1, tile);
    }
    flowers(b, x, 1.65, z + .2, d);
  }
}

function portal(b: Masonry, d: Design) {
  const { height: h, wood, tile, crown, facade } = d;
  const top = h - 2.05, arch = crown === "fan" || crown === "terrace";
  const spring = arch ? top - 1.62 : top;
  b.box(9.4, h - top, .34, 0, (h + top) / 2, front, facade);
  if (arch) {
    const spandrel = new THREE.Shape();
    spandrel.moveTo(-4.7, 0);
    spandrel.absellipse(0, 0, 4.7, 1.62, Math.PI, 0, true);
    spandrel.lineTo(4.7, 1.62); spandrel.lineTo(-4.7, 1.62);
    relief(b, spandrel, .34, 0, spring, front - .17, facade);
    const rim = new THREE.Shape();
    rim.absellipse(0, 0, 5.1, 1.92, 0, Math.PI, false);
    rim.absellipse(0, 0, 4.69, 1.61, Math.PI, 0, true);
    relief(b, rim, .48, 0, spring, front - .15, stone);
    b.box(.57, .46, .56, 0, top + .1, front + .09, tile);
  } else {
    b.box(10.53, .32, .76, 0, top + .12, front, wood);
    b.box(10.84, .12, .82, 0, top + .32, front, tile);
    for (const s of [-1, 1]) b.box(1.68, .23, .37, s * 4.21, top - .52, front, wood, s * .72);
  }
  for (const s of [-1, 1]) {
    const x = 4.9 * s;
    b.box(.39, spring, .6, x, spring / 2, front, arch ? stone : wood);
    b.box(.64, .54, .74, x, .27, front, stone);
    b.box(.67, .22, .74, x, spring, front, stone);
    b.box(.54, .12, .68, x, spring - .15, front, tile);
    if (d.shop) {
      for (let i = 0; i < 5; i++) b.box(.17, .82 - .24 * Math.abs(2 - i), .12, s * (4.28 + i * .32), h - 1.02, front + .18, i % 2 ? tile : stone);
    } else {
      for (let i = 0; i < 3; i++) b.box(.22, .22, .12, s * (4.41 + i * .51), h - 1.02, front + .18, i === 1 ? tile : stone, Math.PI / 4);
    }
  }
  // Recess for the nameplate and a clear space on either side for mastery stars.
  b.box(7.98, 1.25, .16, 0, h - 1.02, front + .22, wood);
  b.box(6.32, 1.28, .2, 0, h - 1.02, front + .22, tile);
}

function roofline(b: Masonry, d: Design) {
  const { height: h, wood, tile, roof, facade, shop, crown } = d;
  const y = h + .27;
  // A complete perimeter cap. The central opening in a courtyard stays clear.
  for (const s of [-1, 1]) {
    b.box(width + 1, .28, .94, 0, h + .13, s * front, roof);
    b.box(.95, .28, depth - .94, s * edge, h + .13, 0, roof);
  }
  if (shop) {
    b.box(width, .2, depth, 0, h + .1, 0, d.plaster);
    if (crown !== "terrace" && crown !== "pergola") {
      const peak = crown === "pediment" ? 3.3 : 2.1;
      const hip = new THREE.ConeGeometry(Math.SQRT2 * (edge + .42), peak, 4)
        .rotateY(Math.PI / 4).scale(1, 1, (depth + .84) / (width + .84));
      b.add(hip, 0, y + peak / 2 - .06, 0, roof);
    }
    for (const s of [-1, 1]) {
      b.box(width, .2, .2, 0, h - .11, 3.16 * s, wood);
      b.box(.2, .18, 6.15, 3.11 * s, h - .1, 0, tile);
    }
  }
  if (crown === "fan") {
    for (const [r, dz, color] of [[3.9, -.31, stone], [3.54, .13, wood], [3.2, .21, glass]] as const) {
      const fan = new THREE.Shape();
      fan.absellipse(0, 0, r, r * .61, 0, Math.PI, false);
      relief(b, fan, dz < 0 ? .5 : .1, 0, y - .03, front + dz, color);
    }
    for (let i = -3; i <= 3; i++) {
      const angle = i * Math.PI / 8, x = 1.6 * Math.sin(angle), dy = .98 * Math.cos(angle);
      b.box(.09, 2 * Math.hypot(x, dy), .1, x, y + dy, front + .32, tile, -Math.atan2(x, dy));
    }
    b.box(8.5, .15, .84, 0, y, front, stone);
  } else if (crown === "pediment") {
    const gable = new THREE.Shape();
    gable.moveTo(-5, 0); gable.lineTo(0, 2.48); gable.lineTo(5, 0);
    relief(b, gable, .5, 0, y - .06, front - .25, facade);
    for (const s of [-1, 1]) b.box(5.87, .28, .86, s * 2.5, y + 1.19, front, stone, -s * .46);
    b.add(new THREE.CylinderGeometry(.73, .73, .18, 24), 0, y + .95, front + .27, wood, 0, Math.PI / 2);
    b.box(.66, .66, .12, 0, y + .95, front + .39, tile, Math.PI / 4);
  } else if (crown === "terrace") {
    b.box(width + .42, .19, .52, 0, y + .93, front, stone);
    for (let i = -12; i <= 12; i++) b.add(new THREE.CylinderGeometry(.09, .18, .92, 8), i * .62, y + .45, front, stone);
    for (const s of [-1, 1]) {
      b.box(.6, 1.28, .67, s * 7.82, y + .64, front, facade);
      b.add(new THREE.SphereGeometry(.39, 10, 8), s * 7.82, y + 1.52, front, tile);
    }
  } else if (crown === "pergola") {
    for (const x of [-6, -2, 2, 6]) b.box(.24, 1.45, .26, x, y + .7, front, wood);
    b.box(13.6, .23, .34, 0, y + 1.44, front, wood);
    for (let i = -9; i <= 9; i++) b.box(.23, .17, 2.3, i * .7, y + 1.6, front, wood, 0, .09);
    for (const x of [-4, 0, 4]) flowers(b, x, y + .17, front, d);
  } else {
    for (let i = 0; i < 3; i++) {
      b.box(9 - 2 * i, .59, .55, 0, y + .28 + i * .57, front, facade);
      b.box(9.35 - 2 * i, .13, .7, 0, y + .57 + i * .57, front, stone);
    }
    for (let i = -3; i <= 3; i++) b.box(.48, .48, .1, i * .95, y + .69, front + .31, i % 2 ? wood : tile, Math.PI / 4);
  }
}

// Carry the colours around the garden sides and into the gallery. The closed
// walls have a pale lining for example text. Art and its trim occupy y=.74 through 6.58.
export function buildTownhouse(hall: THREE.Group, d: Design, setback: number) {
  // Only the shell casts shadows. Thin inlays, glazing and paving would
  // otherwise cast striped shadows on their own surfaces.
  const shell = new Masonry(), b = new Masonry();
  const { height: h, wood, tile, facade, plaster } = d;
  b.box(9, .035, setback + 1, 0, -.015, front + setback / 2, "#d5cdb7");
  b.box(width, .12, depth, 0, -.06, 0, "#ded4bc");
  b.box(4, .014, depth, 0, .012, 0, plaster);
  for (let z = -front + 2; z < front; z += 2) b.box(width, .009, .025, 0, .02, z, "#c9c2ad");
  for (let x = -edge + 2; x < edge; x += 2) b.box(.025, .009, depth, x, .02, 0, "#c9c2ad");

  shell.box(width + .3, h, .3, 0, h / 2, -front, facade);
  b.box(width, h, .04, 0, h / 2, -front + .15, plaster);
  for (const side of [-1, 1]) {
    shell.box(.3, h, depth, side * edge, h / 2, 0, facade);
    b.box(.04, h, depth, side * (edge - .15), h / 2, 0, plaster);
    shell.box(3.45, h, .34, side * (edge - 1.575), h / 2, front, facade);
    b.box(.28, h, .46, side * edge, h / 2, front, stone);
    b.box(.24, .012, depth, side * 5.4, .023, 0, facade);
    for (let i = -6; i <= 6; i++)
      b.box(.28, .01, .28, side * 5.4, .028, i, i % 2 ? wood : tile, 0, 0, Math.PI / 4);
    windowBay(b, side * 6.54, d);
  }

  // Glazed skirting and a contrasting cornice, clear of the captions and controls.
  for (const [y, rise, color] of [[.27, .54, wood], [.57, .08, tile], [h - .19, .34, wood], [h - .42, .08, tile]] as const) {
    b.box(width + .45, rise, .46, 0, y, -front, color);
    for (const side of [-1, 1]) {
      b.box(.44, rise, depth, side * edge, y, 0, color);
      b.box(3.54, rise, .47, side * 6.47, y, front, color);
    }
  }
  for (let i = -10; i <= 10; i++) {
    const color = i % 2 ? tile : stone;
    if (d.bay === "roundel") b.add(new THREE.CircleGeometry(.16, 12), i * .73, .27, -front + .25, color);
    else if (d.bay === "awning") b.box(.31, .53, .06, i * .73, .27, -front + .24, color);
    else b.box(.23, .23, .08, i * .73, .27, -front + .24, color, d.shop ? 0 : Math.PI / 4);
  }

  // Shuttered windows visible from the canal and the paths between gardens.
  for (const side of [-1, 0, 1]) {
    const yaw = side ? side * Math.PI / 2 : Math.PI;
    const offsets = d.bay === "balcony" || d.bay === "lattice" ? [-3.3, 3.3] : [-4.65, 0, 4.65];
    for (const offset of offsets) {
      const x = side ? side * edge : offset, z = side ? offset : -front;
      const y = h * .55;
      const outward = (distance: number) => [x + side * distance, z - (side ? 0 : distance)] as const;
      if (d.bay === "roundel") {
        for (const [radius, dz, color] of [[1.21, .2, stone], [.99, .24, wood], [.6, .28, tile]] as const) {
          const [cx, cz] = outward(dz);
          b.add(new THREE.CircleGeometry(radius, 20), cx, y, cz, color, 0, 0, yaw);
        }
        continue;
      }
      b.box(2.26, 2.57, .18, x + side * .2, y, z - (side ? 0 : .2), stone, 0, 0, yaw);
      for (const s of [-1, 1])
        b.box(.86, 2.22, .12, x + (side ? side * .3 : s * .49), y, z + (side ? s * .49 : -.3), wood, 0, 0, yaw);
      b.box(2.6, .18, .56, x + side * .24, y - 1.32, z - (side ? 0 : .24), stone, 0, 0, yaw);
      const [cx, cz] = outward(.38);
      if (d.bay === "garden" || d.bay === "balcony") {
        b.add(new THREE.CircleGeometry(1.13, 16, 0, Math.PI), cx, y + 1.2, cz, stone, 0, 0, yaw);
        b.box(.55, .55, .09, cx, y + 1.63, cz, tile, Math.PI / 4, 0, yaw);
      } else if (d.bay === "lattice") {
        for (let i = -2; i <= 2; i++) b.box(1.94, .09, .08, cx, y + i * .4, cz, tile, 0, 0, yaw);
      } else {
        b.box(2.67, .19, .98, cx, y + 1.3, cz, tile, 0, .4, yaw);
      }
    }
  }

  // Offset the wreath from the window muntins, below any canopy or awning.
  wreath(b, d.shop ? 6.54 : -6.54, d.bay === "roundel" ? 3.65 : 3.32, front + .59, .52, d.shop ? "#ffb637" : "#ce1430");
  portal(b, d);
  roofline(shell, d);
  b.finish(hall);
  shell.finish(hall).castShadow = true;
}
