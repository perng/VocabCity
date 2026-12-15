import * as THREE from "three";
import { Masonry } from "./masonry";

// Mint Happysaur, based on the waving illustration in public/mascot.
// Batch the solid parts at each joint and trace their silhouettes in charcoal.
const skin = "#95d785", leaf = "#5a8765", cream = "#fff9e5", peach = "#ffac96";
const ink = "#201b1d";
type Point = [number, number, number];

function silhouette(geometry: THREE.BufferGeometry) {
  const { position, normal } = geometry.attributes;
  const edge = position.clone();
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).addScaledVector(n.fromBufferAttribute(normal, i), .023);
    edge.setXYZ(i, p.x, p.y, p.z);
  }
  return edge;
}

function outlined(b: Masonry, parent: THREE.Group) {
  const solid = b.finish(parent);
  solid.material.emissive.set("#213337");
  const shell = new THREE.BufferGeometry().setAttribute("position", silhouette(solid.geometry));
  shell.setIndex(solid.geometry.index);
  const outline = new THREE.Mesh(shell, new THREE.MeshBasicMaterial({
    color: "#3a3234", side: THREE.BackSide, toneMapped: false,
  }));
  parent.add(outline);
  return { solid, outline };
}

function oval(b: Masonry, tint: string, x: number, y: number, z: number,
  w: number, h: number, d: number, turn = 0, tilt = 0, yaw = 0) {
  const g = new THREE.SphereGeometry(1, 24, 16);
  b.add(g.scale(w, h, d), x, y, z, tint, turn, tilt, yaw);
}

// Taper a rounded plate towards its tip, keeping a wide base in the skin.
function plate(b: Masonry, center: Point, size: number, turn: number) {
  const g = new THREE.SphereGeometry(1, 20, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), r = 1 - .48 * y;
    p.setXYZ(i, r * p.getX(i), 1.23 * y, .66 * r * p.getZ(i));
  }
  joinSeam(g, g.parameters.widthSegments);
  g.computeVertexNormals();
  b.add(g.scale(size, size, size), ...center, leaf, turn);
}

// Wrap a full turn onto the first vertex of each row so both edges share normals.
function joinSeam(g: THREE.BufferGeometry, columns: number) {
  const index = g.getIndex()!;
  for (let i = 0; i < index.count; i++) {
    const k = index.getX(i);
    if (k % (columns + 1) === columns) index.setX(i, k - columns);
  }
}

// Closely fitting coloured areas follow the same curved surfaces as the skin.
function patch(b: Masonry, color: string, columns: number, rows: number,
  point: (u: number, v: number) => Point, wrap = false) {
  const p: number[] = [], indices: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    p.push(...point(i / columns, j / rows));
    if (!i || !j) continue;
    const k = j * (columns + 1) + i;
    indices.push(k - columns - 2, k - columns - 1, k, k - columns - 2, k, k - 1);
  }
  const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(indices);
  if (wrap) joinSeam(g, columns);
  b.add(g, 0, 0, 0, color);
}

function head(parent: THREE.Group) {
  const b = new Masonry();
  // A broad forehead and soft cheeks. Keep the face on the same surface as
  // the skull so the features stay attached as Happysaur turns and nods.
  const width = (y: number) => .94 - .085 * y + .065 * Math.exp(-(((y + .36) / .24) ** 2));
  const depth = (y: number) => .805 - .064 * y;
  const face = (x: number, y: number, lift = .008): Point => [x, y,
    lift + depth(y) * Math.sqrt(1 - (x / width(y)) ** 2 - (y / .876) ** 2)];
  const skull = new THREE.SphereGeometry(1, 56, 40);
  const p = skull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) * .876;
    p.setXYZ(i, p.getX(i) * width(y), y, p.getZ(i) * depth(y));
  }
  joinSeam(skull, skull.parameters.widthSegments);
  skull.computeVertexNormals();
  b.add(skull, 0, 0, 0, skin);
  for (let i = 0; i < 5; i++) {
    const a = -.025 + i * .53;
    plate(b, [.89 * Math.sin(a), .819 * Math.cos(a), -.283 - .083 * i], .226 - .008 * i, -a);
  }
  outlined(b, parent);

  function dot(color: string, x: number, y: number, w: number, h: number, lift?: number) {
    patch(b, color, 24, 8, (u, v) => {
      const t = 2 * u - 1;
      return face(x + w * t, y + h * (2 * v - 1) * Math.sqrt(1 - t * t), lift);
    });
  }
  for (const s of [-1, 1]) {
    dot(peach, .617 * s, -.329, .133, .088);
    dot("#100e10", .506 * s, -.122, .08, .106);
    dot("#ffffff", .506 * s + .023, -.078, .023, .024, .016);
  }
  b.finish(parent);

  const halfWidth = .193;
  const top = (t: number) => -.317 + .065 * t * t;
  const bottom = (t: number) => -.252 - .295 * Math.sqrt(1 - t * t);
  patch(b, "#441c25", 32, 12, (u, v) => {
    const t = 2 * u - 1;
    return face(halfWidth * t, bottom(t) * (1 - v) + top(t) * v);
  });
  patch(b, "#ff858b", 24, 8, (u, v) => {
    const t = 2 * u - 1;
    return face(halfWidth * .8 * t, bottom(.8 * t) + v * .119 * (1 - t * t), .016);
  });
  for (const line of [top, bottom]) patch(b, ink, 32, 2, (u, v) => {
    const t = 2 * u - 1;
    return face(halfWidth * t, line(t) + (v - .5) * .026, .021);
  });
  const mouth = b.finish(parent);
  mouth.name = "story-mouth";
  const points = mouth.geometry.getAttribute("position");
  // A halfway pose keeps the tongue on the curved face as the lower lip rises.
  mouth.geometry.morphAttributes.position = [.5, .93].map(closed => {
    const target = points.clone();
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), y = points.getY(i);
      const raise = Math.max(0, top(x / halfWidth) - y) * closed;
      target.setXYZ(i, x, y + raise, points.getZ(i) + face(x, y + raise)[2] - face(x, y)[2]);
    }
    return target;
  });
  mouth.updateMorphTargets();
  return (closed: number) => {
    const blend = mouth.morphTargetInfluences!;
    blend[1] = THREE.MathUtils.clamp((closed - .5) / .43, 0, 1);
    blend[0] = Math.min(2 * closed, 1 - blend[1]);
  };
}

function torso(parent: THREE.Group) {
  const b = new Masonry();
  const belly = (u: number, y: number, angle: number, lift = 0): Point => {
    const a = (2 * u - 1) * angle, r = Math.sqrt(1 - y * y) * (1 - .2 * y) + lift;
    return [.615 * r * Math.sin(a), 1.115 + .824 * y, .538 * r * Math.cos(a)];
  };
  patch(b, skin, 44, 36, (u, v) => belly(u, 2 * v - 1, Math.PI), true);
  // Small tucked arm and the first plates along the back.
  oval(b, skin, .522, 1.192, .337, .181, .408, .183, -.23, -.392);
  plate(b, [.502, 1.283, -.316], .166, -1.12);
  plate(b, [.644, .944, -.446], .164, -1.02);
  outlined(b, parent);

  patch(b, cream, 24, 40, (u, v) => {
    const a = Math.PI * (v - .5);
    return belly(u, .681 * Math.sin(a) - .145, .635 * Math.cos(a), .012);
  });
  b.finish(parent);
}

function feet(parent: THREE.Group) {
  const b = new Masonry();
  for (const s of [-1, 1]) {
    oval(b, skin, .38 * s, .462, .048, .26, .411, .304, s * .06);
    oval(b, skin, .39 * s, .155, .159, .278, .14, .37, 0, 0, s * .1);
  }
  outlined(b, parent);
}

function tail(parent: THREE.Group) {
  const b = new Masonry();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(), new THREE.Vector3(.327, -.139, -.39),
    new THREE.Vector3(.793, -.17, -.627), new THREE.Vector3(1.115, -.06, -.655),
    new THREE.Vector3(1.292, .172, -.639),
  ]);
  const surface = (u: number, v: number): Point => {
    const a = u * Math.PI * 2, tangent = curve.getTangent(v);
    const side = new THREE.Vector3(0, 1, 0).cross(tangent).normalize();
    const up = tangent.clone().cross(side);
    const r = .354 * (1 - .836 * v ** 1.65);
    return curve.getPoint(v).addScaledVector(side, r * Math.cos(a)).addScaledVector(up, r * Math.sin(a)).toArray();
  };
  patch(b, skin, 24, 30, surface, true);
  oval(b, skin, ...curve.getPoint(1).toArray(), .058, .058, .058);
  plate(b, surface(.25, .58), .133, -.42);
  outlined(b, parent);
}

// The salute arcs around the cheek. Blend the two bends with their outlines
// so the mitten meets the wrist without stretching the arm's cross section.
function wavingArm(arm: THREE.Group, wrist: THREE.Group) {
  const b = new Masonry();
  const shoulder = new THREE.Vector3(.12, -.058, .023);
  const wave = new THREE.Vector3(-.64, .444, .161);
  const salute = new THREE.Vector3(-.529, 1.213, .60);
  const low = new THREE.QuadraticBezierCurve3(shoulder, new THREE.Vector3(-.523, .014, .023), wave);
  const high = new THREE.CubicBezierCurve3(shoulder, new THREE.Vector3(-.57, .106, .023),
    new THREE.Vector3(-1.024, .632, .662), salute);
  b.add(new THREE.TubeGeometry(low, 16, .147, 16), 0, 0, 0, skin);
  const { solid, outline } = outlined(b, arm);
  const raised = new THREE.TubeGeometry(high, 16, .147, 16);
  solid.geometry.morphAttributes.position = [raised.attributes.position];
  solid.geometry.morphAttributes.normal = [raised.attributes.normal];
  outline.geometry.morphAttributes.position = [silhouette(raised)];
  solid.updateMorphTargets();
  outline.updateMorphTargets();
  oval(b, skin, -.02, .047, 0, .176, .215, .167, .36);
  oval(b, skin, .065, .161, .011, .091, .107, .123, .22);
  outlined(b, wrist);
  return (amount: number) => {
    wrist.position.lerpVectors(wave, salute, amount);
    solid.morphTargetInfluences![0] = outline.morphTargetInfluences![0] = amount;
  };
}

export function buildMascot(parent: THREE.Group) {
  const body = new THREE.Group(), neck = new THREE.Group(), tailBase = new THREE.Group();
  const arm = new THREE.Group(), wrist = new THREE.Group();
  parent.add(body, tailBase);
  body.add(neck, arm);
  arm.add(wrist);
  tailBase.position.set(.087, .794, -.14);
  arm.position.set(-.378, 1.298, .094);
  wrist.name = "saluting-hand";

  feet(parent);
  tail(tailBase);
  torso(body);
  const smile = head(neck);

  const raiseArm = wavingArm(arm, wrist);

  let greeting = 0, telling = 0;
  const { lerp, smootherstep, damp, clamp } = THREE.MathUtils;
  function update(t: number, dt: number, nearby: boolean, saluteSeconds?: number, speechLevel?: number) {
    greeting += ((nearby ? 1 : 0) - greeting) * (1 - Math.exp(-4 * dt));
    telling = damp(telling, speechLevel === undefined ? 0 : 1, 15, dt);
    const voice = clamp(speechLevel ?? 0, 0, 1);
    smile(.93 * telling * (1 - voice));

    // Draw the hand out first, bring the fingertips to the temple and give a
    // small nod while holding the salute. Release the wrist before the arm.
    const s = saluteSeconds ?? 0;
    const lift = (a: number, b: number, c: number, d: number) =>
      smootherstep(s, a, b) * (1 - smootherstep(s, c, d));
    const ready = lift(0, .17, .17, .45), salute = lift(.11, .55, 1.18, 1.65);
    const hand = lift(.17, .54, 1.13, 1.58), nod = lift(.54, .79, .79, 1.13);
    const breath = Math.sin(t * 2.18);
    const wave = Math.sin(t * 6.55) * (.62 + .38 * Math.cos(t * 2.22)) * (1 - telling);
    body.scale.y = 1 + .006 * breath;
    neck.position.set(.067 - .089 * salute, 2.356 - .055 * salute - .032 * nod, .117);
    neck.rotation.set(
      lerp(.015 + .034 * breath + .09 * greeting + .033 * voice, .11, salute) + .11 * nod,
      lerp(-.107 + .045 * Math.sin(t * 1.64), 0, salute),
      lerp(-.25 + .047 * Math.sin(t * 1.87) + .11 * telling, .18, salute));
    raiseArm(salute);
    arm.rotation.z = lerp(.015 - .106 * greeting + .053 * wave + .18 * ready + .48 * telling, 0, salute);
    wrist.scale.x = 1 - .13 * hand;
    wrist.rotation.set(.085 * Math.sin(t * 6.55 - .62) * (1 - hand), -.28 * hand,
      lerp(.12 + (.15 + .237 * greeting) * wave + .15 * ready, -1.03, hand));
    tailBase.rotation.y = .153 * Math.sin(t * 2.43) + .18 * salute;
    tailBase.rotation.z = .047 * Math.sin(t * 2.43 - .78);
  }
  update(0, 0, false);
  return { update };
}
