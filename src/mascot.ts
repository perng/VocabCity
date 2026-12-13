import * as THREE from "three";
import { Masonry } from "./masonry";

// The dinosaur from mascot/welcome.webp at Gate Square scale. Keep one
// vertex-coloured mesh per moving part, with the pivots at the joints.
const skin = "#78cc78", leaf = "#32874a", spot = "#499952", cream = "#ffe6a0";
const ink = "#18231b", ivory = "#fffae4", red = "#bd243a", gold = "#ffc054";
type Point = [number, number, number];

function oval(b: Masonry, tint: string, x: number, y: number, z: number,
  w: number, h: number, d: number, turn = 0, tilt = 0, yaw = 0) {
  const large = w + h + d > .9;
  const g = new THREE.SphereGeometry(1, large ? 24 : 14, large ? 16 : 9);
  b.add(g.scale(w, h, d), x, y, z, tint, turn, tilt, yaw);
}

function finger(b: Masonry, a: Point, c: Point, radius: number) {
  const axis = new THREE.Vector3(...c).sub(new THREE.Vector3(...a));
  const mid = axis.clone().multiplyScalar(.5).add(new THREE.Vector3(...a));
  const g = new THREE.CapsuleGeometry(radius, axis.length(), 4, 10);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()));
  b.add(g, mid.x, mid.y, mid.z, skin);
}

// The wave has splayed fingers. Fold the thumb in and straighten all four
// fingertips into one plane as the hand approaches the brow.
function palm(wrist: THREE.Group) {
  function shape(flat: boolean) {
    const b = new Masonry();
    oval(b, skin, -.041, .103, 0, .186, .196, .11, .22);
    for (let i = 0; i < 4; i++) {
      const x = i - 1.5;
      const tip: Point = flat ? [-.061 + x * .087, .391 - .02 * x * x + .012 * x, .02]
        : [-.094 + x * .123, .376 - .042 * x * x + .029 * x, .02];
      finger(b, [-.066 + x * .071, .189, 0], tip, .054);
    }
    finger(b, [.075, .08, .029], flat ? [.122, .217, .076] : [.216, .222, .063], .065);
    return b.finish(wrist);
  }
  const hand = shape(false), flat = shape(true);
  flat.removeFromParent();
  hand.geometry.morphAttributes.position = [flat.geometry.attributes.position];
  hand.geometry.morphAttributes.normal = [flat.geometry.attributes.normal];
  hand.updateMorphTargets();
  return (amount: number) => { hand.morphTargetInfluences![0] = amount; };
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
  // Wide cheeks, a short raised muzzle and a soft chin.
  const width = (y: number) => .75 - .1 * y;
  const depth = (x: number, y: number, nz: number) =>
    .7 * nz + Math.max(0, nz) * .185 * Math.exp(-((x / .45) ** 2 + ((y + .205) / .33) ** 2));
  const face = (x: number, y: number, lift = .007): Point => [x, y,
    lift + depth(x, y, Math.sqrt(1 - (x / width(y)) ** 2 - (y / .74) ** 2))];
  const skull = new THREE.SphereGeometry(1, 56, 40);
  const p = skull.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) * .74, x = p.getX(i) * width(y);
    p.setXYZ(i, x, y, depth(x, y, p.getZ(i)));
  }
  joinSeam(skull, skull.parameters.widthSegments);
  skull.computeVertexNormals();
  b.add(skull, 0, 0, 0, skin);
  // A scalloped ridge from the crown down to the back of the neck.
  for (let i = 0; i < 6; i++) {
    const a = .06 + i * .52;
    oval(b, leaf, .265 + .377 * Math.sin(a), .705 * Math.cos(a), -.378 * Math.sin(a),
      .17, .196, .205, -.25, -a);
  }

  for (const s of [-1, 1]) {
    // Crescent eyes and a softer pair of raised eyebrows.
    for (const brow of [false, true]) {
      patch(b, ink, 24, 3, (u, v) => {
        const t = 2 * u - 1;
        const y = brow ? .399 - .045 * t * t - .019 * s * t : .067 - .097 * t * t;
        const r = Math.sqrt(1 - t * t);
        return face(.355 * s + t * (brow ? .085 : .135), y + (v - .5) * r * (brow ? .035 : .057));
      });
    }
    patch(b, "#fa9293", 16, 6, (u, v) => {
      const t = 2 * u - 1;
      return face(.48 * s + .108 * t, -.156 + .081 * (2 * v - 1) * Math.sqrt(1 - t * t));
    });
    oval(b, "#25412c", ...face(s * .134, -.116), .021, .03, .012, -s * .72);
    patch(b, ink, 12, 2, (u, v) => {
      const t = 2 * u - 1;
      return face(.255 * s + .027 * t, -.187 - .023 * t * t - .013 * s * t + (v - .5) * .015);
    });
  }

  b.finish(parent);

  // Layers of the smile bend around the snout, including the tiny single tooth.
  const top = (t: number) => -.26 + .072 * t * t;
  const bottom = (t: number) => -.516 + .328 * t * t;
  patch(b, "#47131b", 32, 16, (u, v) => {
    const t = 2 * u - 1;
    return face(.255 * t, bottom(t) * (1 - v) + top(t) * v);
  });
  patch(b, "#fa808a", 28, 10, (u, v) => {
    const t = 2 * u - 1;
    return face(.18 * t, bottom(.706 * t) + v * (.137 + .021 * Math.sin(Math.PI * t) ** 2) * (1 - t * t), .015);
  });
  patch(b, ivory, 16, 5, (u, v) => {
    const t = 2 * u - 1, x = .087 + .043 * t;
    return face(x, top(x / .255) - (1 - v) * .065 * Math.sqrt(1 - t * t), .015);
  });
  for (const upper of [true, false]) patch(b, ink, 40, 2, (u, v) => {
    const t = 2 * u - 1;
    return face(.256 * t, (upper ? top(t) : bottom(t)) + (v - .5) * .014, .019);
  });
  const mouth = b.finish(parent);
  mouth.name = "story-mouth";
  const points = mouth.geometry.getAttribute("position");
  // Fit the tongue, tooth and lip to the same rounded muzzle at each opening.
  // The half-closed pose keeps the tongue above the curved skin as it rises.
  mouth.geometry.morphAttributes.position = [.5, .93].map(closed => {
    const target = points.clone();
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), y = points.getY(i);
      const raise = Math.max(0, top(x / .255) - y) * closed;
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
    const a = (2 * u - 1) * angle, r = Math.sqrt(1 - y * y) * (1 - .18 * y) + lift;
    return [.605 * r * Math.sin(a), 1.165 + .835 * y, .525 * r * Math.cos(a)];
  };
  patch(b, skin, 44, 36, (u, v) => belly(u, 2 * v - 1, Math.PI), true);
  patch(b, cream, 18, 32, (u, v) => belly(u, 1.88 * v - .994, .615, .008));
  for (const line of [-.7, -.43, -.13, .17, .47]) patch(b, "#daaa58", 20, 2, (u, v) =>
    belly(u, line + .025 * v + .065 * (2 * u - 1) ** 2, .61, .014));

  // The nearer arm curls up to a thumbs-up, with the fingers tucked into the palm.
  oval(b, skin, .513, 1.362, .125, .188, .358, .198, .48, -.32);
  oval(b, skin, .578, 1.197, .366, .174, .186, .278, 0, .48);
  oval(b, skin, .558, 1.33, .523, .188, .204, .122, .13);
  finger(b, [.604, 1.426, .538], [.651, 1.678, .517], .076);
  for (let i = 0; i < 3; i++) {
    const y = 1.216 + i * .105;
    finger(b, [.437, y, .568], [.555, y + .013, .58], .071);
  }

  // A knitted scarf with two overlapping folds, striped fringe and a brass star.
  oval(b, "#83172b", 0, 1.683, .006, .558, .148, .473, .06);
  oval(b, red, 0, 1.758, .014, .565, .139, .487, -.052);
  oval(b, red, -.352, 1.513, .411, .112, .33, .061, -.21, -.21);
  for (const i of [0, 1]) patch(b, i ? ivory : gold, 12, 2, (u, v) => {
    const a = Math.PI * (u - .5), y = -.75 + .166 * i + .082 * v, r = Math.sqrt(1 - y * y);
    const p = new THREE.Vector3(.114 * r * Math.sin(a), .33 * y, .065 * r * Math.cos(a));
    p.applyEuler(new THREE.Euler(-.21, 0, -.21));
    return [p.x - .352, p.y + 1.513, p.z + .411];
  });
  oval(b, red, -.296, 1.691, .431, .161, .136, .131);
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, radius = i % 2 ? .048 : .101;
    if (i === 0) star.moveTo(0, radius);
    else star.lineTo(Math.sin(a) * radius, Math.cos(a) * radius);
  }
  star.closePath();
  b.add(new THREE.ExtrudeGeometry(star, { depth: .015, bevelSize: .007, bevelThickness: .006, bevelSegments: 2 }),
    -.296, 1.691, .556, gold, .18);
  b.finish(parent);
}

function feet(parent: THREE.Group) {
  const b = new Masonry();
  for (const s of [-1, 1]) {
    oval(b, skin, .433 * s, .549, .049, .29, .464, .345, s * .06);
    oval(b, skin, .49 * s, .178, .192, .326, .181, .435, 0, 0, s * .22);
    for (let i = -1; i <= 1; i++) {
      const x = s * (.54 + .157 * i), z = .58 - .054 * i * i - .029 * i;
      oval(b, ivory, x, .094, z, .087, .091, .117, 0, .21, s * (.2 + i * .17));
    }
    for (const [cx, cy, r] of [[.18, .174, .061], [.106, .091, .041], [.08, .218, .026]]) {
      patch(b, spot, 12, 5, (u, v) => {
        const t = 2 * u - 1, x = s * cx + t * r, y = cy + (2 * v - 1) * r * Math.sqrt(1 - t * t);
        const z = .345 * Math.sqrt(1 - (x / .29) ** 2 - (y / .464) ** 2);
        return [s * .433 + x - s * .06 * y, .549 + y + s * .06 * x, .052 + z];
      });
    }
  }
  b.finish(parent);
}

function tail(parent: THREE.Group) {
  const b = new Masonry();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(), new THREE.Vector3(.38, -.096, -.42),
    new THREE.Vector3(.942, -.057, -.663), new THREE.Vector3(1.284, .159, -.712),
    new THREE.Vector3(1.452, .476, -.688),
  ]);
  const surface = (u: number, v: number, scale = 1): Point => {
    const a = u * Math.PI * 2, tangent = curve.getTangent(v);
    const side = new THREE.Vector3(0, 1, 0).cross(tangent).normalize();
    const up = tangent.clone().cross(side);
    const r = .365 * (1 - .912 * v ** 1.5) * scale;
    return curve.getPoint(v).addScaledVector(side, r * Math.cos(a)).addScaledVector(up, r * Math.sin(a)).toArray();
  };
  patch(b, skin, 24, 30, surface, true);
  patch(b, cream, 12, 30, (u, v) => surface(.54 + .42 * u, v, 1.012));
  oval(b, skin, ...surface(0, 1, 0), .033, .033, .033);
  for (let i = 0; i < 5; i++) {
    const r = .141 - i * .018;
    oval(b, leaf, ...surface(.25, .255 + .146 * i), r, r, r);
  }
  for (let i = 0; i < 4; i++) {
    patch(b, spot, 12, 6, (u, v) => {
      const t = 2 * u - 1;
      return surface(.364 + .079 * (i % 2) + .036 * t,
        .465 + i * .104 + (.041 - .006 * i) * (v * 2 - 1) * Math.sqrt(1 - t * t), 1.015);
    });
  }
  b.finish(parent);
}

export function buildMascot(parent: THREE.Group) {
  const body = new THREE.Group(), neck = new THREE.Group(), tailBase = new THREE.Group();
  const arm = new THREE.Group(), wrist = new THREE.Group();
  parent.add(body, tailBase);
  body.add(neck, arm);
  arm.add(wrist);
  neck.position.set(.043, 2.478, .117);
  tailBase.position.set(.087, .803, -.14);
  arm.position.set(-.378, 1.506, .034);
  wrist.position.set(-.675, .578, .162);
  wrist.name = "saluting-hand";

  feet(parent);
  tail(tailBase);
  torso(body);
  const smile = head(neck);

  const b = new Masonry();
  const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(.092, -.046, 0),
    new THREE.Vector3(-.429, .18, .064), new THREE.Vector3(-.692, .618, .162));
  const rings = 14, sides = 16;
  const sleeve = new THREE.TubeGeometry(path, rings, 1, sides);
  const { position, normal } = sleeve.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = Math.floor(i / (sides + 1)) / rings;
    const radius = .17 - .08 * t;
    const p = new THREE.Vector3().fromBufferAttribute(position, i);
    p.addScaledVector(new THREE.Vector3().fromBufferAttribute(normal, i), radius - 1);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  b.add(sleeve, 0, 0, 0, skin);
  b.finish(arm);
  const flatten = palm(wrist);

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
    neck.position.set(.043 - .089 * salute, 2.478 - .055 * salute - .032 * nod, .117);
    neck.rotation.set(
      lerp(.015 + .034 * breath + .09 * greeting + .033 * voice, .11, salute) + .11 * nod,
      lerp(-.107 + .045 * Math.sin(t * 1.64), 0, salute),
      lerp(-.178 + .047 * Math.sin(t * 1.87) + .11 * telling, .18, salute));
    arm.position.set(-.378, 1.506 + .19 * salute, .034 + .12 * salute);
    arm.rotation.set(.265 * salute, 0,
      lerp(.015 - .106 * greeting + .053 * wave + .18 * ready + .48 * telling, -.32, salute));
    flatten(hand);
    wrist.scale.x = 1 - .22 * hand;
    wrist.rotation.set(.085 * Math.sin(t * 6.55 - .62) * (1 - hand), -.28 * hand,
      lerp(.12 + (.15 + .237 * greeting) * wave + .15 * ready, -.83, hand));
    tailBase.rotation.y = .153 * Math.sin(t * 2.43) + .18 * salute;
    tailBase.rotation.z = .047 * Math.sin(t * 2.43 - .78);
  }
  update(0, 0, false);
  return { update };
}
