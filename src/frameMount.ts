import * as THREE from "three";
import { finishes, frameCanvas, FRAME_INSET, type FrameStyle } from "./frames";
import { Masonry } from "./masonry";

// A section through the moulding, from its outside edge to the recessed mat.
// Each step is a fraction of the rail width and the depth from the wall.
const mouldings = {
  flat: [[0, .12], [0, .19], [.08, .21], [.91, .21], [1, .16]],
  stepped: [[0, .12], [0, .22], [.12, .22], [.19, .197], [.81, .197], [.87, .22], [.92, .22], [1, .16]],
  carved: [[0, .12], [.09, .195], [.17, .18], [.37, .224], [.5, .232], [.66, .22], [.82, .19], [.91, .21], [1, .16]],
};

function moulding(style: FrameStyle) {
  const profile = style === "modern" || style === "tile" ? mouldings.flat
    : style === "laurel" || style === "folk" || style === "gilt" ? mouldings.carved : mouldings.stepped;
  const w = 2.6, h = 3.2;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const rings = profile.map(([u, z]) => {
    const inset = w * FRAME_INSET * u, x = w / 2 - inset, y = h / 2 - inset;
    return [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
  });
  function quad(points: number[][]) {
    const offset = positions.length / 3;
    for (const [x, y, z] of points) {
      positions.push(x, y, z);
      uvs.push(x / w + .5, y / h + .5);
    }
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
  }
  for (let i = 1; i < rings.length; i++) {
    const outer = rings[i - 1], inner = rings[i];
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      quad([outer[j], outer[k], inner[k], inner[j]]);
    }
  }
  quad(rings[rings.length - 1]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const map = new THREE.CanvasTexture(frameCanvas(style, true));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const rail = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness: .68 }));
  rail.position.y = 3.15;
  return rail;
}

// Individual silhouettes over the top rail. Leave the upper corners free for
// the walk star and checkbox, and stay below the cap on outdoor display walls.
function crest(style: FrameStyle) {
  const m = new Masonry();
  const [dark, base, light, accent] = finishes[style];
  const gold = "#e4a53e";
  const disc = (x: number, y: number, z: number, rx: number, ry: number, color: string, angle = 0) =>
    m.add(new THREE.SphereGeometry(1, 12, 8).scale(rx, ry, .045), x, y, z, color, angle);
  const square = (x: number, y: number, z: number, size: number, color: string) =>
    m.box(size, size, .055, x, y, z, color, Math.PI / 4);

  switch (style) {
    case "lacquer":
      m.box(2.5, .09, .15, 0, .054, .125, base);
      m.box(2.54, .047, .17, 0, .12, .125, dark);
      for (const s of [-1, 1]) m.box(.22, .06, .17, s * 1.29, .147, .125, dark, s * .36);
      square(0, .1, .23, .19, light);
      square(0, .1, .27, .106, dark);
      break;
    case "modern":
      m.box(.64, .096, .13, -.9, .065, .15, dark);
      m.box(.28, .096, .13, -.72, .07, .17, light);
      m.box(.09, .16, .13, -.36, .085, .15, accent);
      break;
    case "laurel":
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          disc(s * (.17 + i * .125), .126 - i * .02, .17, .146, .05, i % 2 ? base : dark, s * .65);
          disc(s * (.18 + i * .125), .094 - i * .019, .21, .09, .024, light, s * .65);
        }
      }
      disc(0, .12, .2, .09, .14, gold);
      break;
    case "wave":
      m.box(1.2, .07, .1, 0, .056, .145, dark);
      disc(0, .066, .16, .24, .24, dark);
      disc(0, .066, .195, .204, .204, base);
      for (let i = 0; i < 4; i++) {
        m.box(.033, i % 2 ? .246 : .36, .024, 0, .066, .26, i % 2 ? light : accent, i * Math.PI / 4);
      }
      disc(0, .066, .278, .054, .054, gold);
      break;
    case "deco":
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          m.box(.36, .06, .09, s * (.52 - i * .1), .052 + .06 * i, .128, i === 1 ? base : dark);
        }
      }
      for (let i = -4; i <= 4; i++) {
        const a = i * .315;
        m.box(.056, .29, .12, .145 * Math.sin(a), .145 * Math.cos(a), .18, i % 2 ? base : light, -a);
      }
      square(0, .036, .241, .13, accent);
      break;
    case "gilt":
      for (const s of [-1, 1]) {
        disc(s * .31, .1, .145, .29, .083, base, -s * .24);
        disc(s * .27, .105, .21, .195, .047, light, -s * .26);
        disc(s * .58, .062, .186, .057, .057, gold);
      }
      disc(0, .12, .166, .137, .185, gold);
      disc(0, .12, .212, .088, .133, dark);
      disc(0, .12, .253, .063, .103, light);
      break;
    case "tile":
      m.box(1.02, .08, .15, 0, .072, .12, dark);
      m.box(.65, .085, .15, 0, .15, .12, light);
      square(0, .124, .18, .246, base);
      square(0, .124, .22, .176, light);
      square(0, .124, .26, .088, accent);
      break;
    case "folk":
      for (const s of [-1, 1]) {
        disc(s * .06, .153, .19, .093, .15, base, -.57 * s);
        for (let i = 0; i < 3; i++) disc(s * (.26 + .1 * i), .1 - .024 * i, .16, .044, .044, i === 1 ? accent : dark);
      }
      square(0, .118, .236, .08, light);
      break;
  }
  const ornament = m.finish(new THREE.Group());
  ornament.position.y = 4.75;
  return ornament;
}

/** Share two static draws per style. Only the learning rim changes per word. */
export class FrameMounts {
  private models = new Map<FrameStyle, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]>();

  add(parent: THREE.Group, style: FrameStyle, target: object) {
    let models = this.models.get(style);
    if (!models) {
      models = [moulding(style), crest(style)];
      this.models.set(style, models);
    }
    for (const model of models) {
      const piece = model.clone(false);
      piece.userData = { frameStyle: style, target };
      piece.receiveShadow = true;
      parent.add(piece);
    }
  }

  dispose() {
    for (const models of this.models.values()) for (const mesh of models) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
    this.models.clear();
  }
}
