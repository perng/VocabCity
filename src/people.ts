import * as THREE from "three";
import { Masonry } from "./masonry";

// The same outfit colours identify people on the map, in conversations and on the street.
export type PersonMood = "idle" | "happy" | "puzzled" | "cheer";
type Look = { skin: string; hair: string; scarf: string; style: "crop" | "bob" | "braids" | "curls" | "bun"; beard?: boolean; glasses?: boolean };
const looks: Record<string, Look> = {
  sailor:    { skin: "#cd8659", hair: "#492c24", scarf: "#bd2939", style: "crop" },
  guide:     { skin: "#efae84", hair: "#783823", scarf: "#1a6763", style: "bob" },
  gardener:  { skin: "#ad6545", hair: "#38211e", scarf: "#d76b5f", style: "braids" },
  merchant:  { skin: "#9f5635", hair: "#291e25", scarf: "#e6a32f", style: "crop", beard: true },
  historian: { skin: "#804531", hair: "#c5bbb4", scarf: "#f8deb2", style: "curls", glasses: true },
  librarian: { skin: "#f2b085", hair: "#3b252c", scarf: "#a53343", style: "bun", glasses: true },
  texture:   { skin: "#ce7950", hair: "#301b14", scarf: "#5c8196", style: "curls" },
  durable:   { skin: "#e3a072", hair: "#974526", scarf: "#2f454d", style: "crop", beard: true },
  surface:   { skin: "#e2a06e", hair: "#211922", scarf: "#2c5461", style: "bun" },
  mineral:   { skin: "#8c462b", hair: "#211823", scarf: "#bc4658", style: "curls" },
  formation: { skin: "#ab6241", hair: "#565051", scarf: "#8d3f24", style: "crop", beard: true },
  structure: { skin: "#efb58b", hair: "#a84723", scarf: "#0f6165", style: "braids", glasses: true },
};
const ivory = "#fff3d4", gold = "#eda838", ink = "#251a22", navy = "#1b314b", leather = "#663521";
const sides = [-1, 1];
type Point = [number, number, number];
type Ring = [y: number, width: number, depth: number, z?: number, x?: number];
const tint = (c: string, to: string, value: number) => "#" + new THREE.Color(c).lerp(new THREE.Color(to), value).getHexString();

// Bake separate pieces together at each joint. Sculpt the broad forms from elliptical
// sections, offsetting their centres for the chin, bent knees and turned-up toes.
class Sculpture extends Masonry {
  form(color: string, rings: Ring[], segments = 16) {
    const positions: number[] = [], triangles: number[] = [];
    rings.forEach(([y, w, d, z = 0, x = 0], i) => {
      for (let j = 0; j < segments; j++) {
        const angle = j * Math.PI * 2 / segments;
        const a = i * segments + j, b = i * segments + (j + 1) % segments;
        positions.push(x + w * Math.sin(angle), y, z + d * Math.cos(angle));
        if (i) triangles.push(a - segments, b - segments, a, b - segments, b, a);
      }
    });
    // Separate normals at each cap keep the light smooth along the sides.
    for (const end of [0, rings.length - 1]) {
      const start = positions.length / 3, offset = end * segments * 3;
      positions.push(...positions.slice(offset, offset + segments * 3));
      for (let j = 1; j < segments - 1; j++) {
        if (end) triangles.push(start, start + j, start + j + 1);
        else triangles.push(start, start + j + 1, start + j);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(triangles);
    this.add(geo, 0, 0, 0, color);
  }

  oval(color: string, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, turn = 0, segments = 12) {
    this.add(new THREE.SphereGeometry(1, segments, Math.max(5, segments / 2)).scale(w, h, d), x, y, z, color, roll, 0, turn);
  }

  seam(color: string, radius: number, ...path: Point[]) {
    const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
    this.add(new THREE.TubeGeometry(curve, path.length * 2, radius, 6, false), 0, 0, 0, color);
  }
}

function portrait(head: THREE.Group, look: Look, mood: PersonMood) {
  const { skin, hair, beard, glasses } = look;
  const face = new Sculpture(), eyes = new Sculpture();
  const rose = tint(skin, "#952d2a", .34);
  face.form(skin, [
    [-.206, .052, .08, .056], [-.192, .094, .122, .043], [-.161, .141, .16, .026],
    [-.105, .188, .189, .013], [-.05, .212, .205, .006], [.014, .22, .211],
    [.08, .22, .208, -.005], [.16, .201, .187, -.012], [.226, .132, .14, -.018], [.252, .05, .055, -.019],
  ], 28);
  if (beard) {
    face.form(hair, [
      [-.237, .05, .078, .056], [-.214, .12, .137, .042], [-.172, .166, .171, .031],
      [-.113, .196, .194, .011], [-.059, .212, .181, -.006],
    ], 24);
  }
  for (const s of sides) {
    face.oval(skin, s * .215, -.022, 0, .043, .063, .04, -.15 * s);
    face.oval(rose, s * .232, -.022, .024, .022, .038, .018, -.15 * s);
    if (look.style !== "crop") face.oval(gold, s * .23, -.073, .029, .014, .019, .014);
    if (look.style === "bob" || look.style === "braids") {
      for (let i = 0; i < 3; i++) {
        const x = .098 + .024 * i;
        face.oval(tint(skin, leather, .53), s * x, -.047 - (i % 2) * .014, .005 + .207 * Math.sqrt(1 - (x / .212) ** 2), .006, .006, .004, 0, s * .58, 8);
      }
    }
    // Whites, irises and a catchlight sit on the same eyelid pivot.
    const x = s * .084;
    if (mood === "cheer") {
      eyes.seam(ink, .01, [s * .044, -.009, .209], [x, .022, .198], [s * .129, -.009, .172]);
    } else {
      eyes.oval("#fff8e9", x, 0, .19, .049, .045, .025, 0, s * .37, 16);
      eyes.oval("#492b23", x - s * .002, .002, .207, .033, .041, .015, 0, s * .3, 16);
      eyes.oval("#1e141a", x - s * .003, .003, .217, .024, .032, .009, 0, s * .27);
      eyes.oval("#ffffff", x - .009, .017, .226, .01, .011, .005, 0, s * .27, 8);
      eyes.seam(ink, .005, [s * .042, .019, .209], [x, .044, .199], [s * .119, .029, .173], [s * .134, .012, .16]);
    }
    const brow = tint(hair, ink, .38);
    const raise = mood === "puzzled" ? s * .024 : mood === "happy" ? .012 : 0;
    face.seam(brow, .01, [s * .044, .093 + raise, .195 - raise * .22], [s * .09, .102 + raise * .6, .182], [s * .144, .074, .152]);
    face.oval(brow, s * .044, .093 + raise, .195 - raise * .22, .01, .01, .01, 0, 0, 8);
    face.oval(brow, s * .144, .074, .152, .01, .01, .01, 0, 0, 8);
    if (beard) {
      face.oval(hair, .187 * s, -.048, .058, .028, .084, .069, -.15 * s);
      face.oval(hair, .043 * s, -.086, .202, .053, .016, .013, -.25 * s, s * .18);
    }
    if (glasses) {
      face.add(new THREE.TorusGeometry(.069, .007, 6, 24), s * .09, .007, .232, ink, 0, 0, s * .15);
      face.seam(ink, .006, [s * .157, .011, .222], [s * .213, .018, .089], [s * .224, .019, .007]);
    }
  }
  if (glasses) face.seam(ink, .006, [-.022, .01, .241], [0, .017, .242], [.022, .01, .241]);
  face.oval(skin, 0, -.028, .204, .025, .051, .026);
  face.oval(tint(skin, rose, .3), 0, -.046, .224, .033, .026, .027);
  if (mood === "puzzled") {
    face.seam("#631d20", .009, [-.052, -.13, .195], [-.011, -.112, .205], [.036, -.12, .202]);
  } else if (mood === "happy" || mood === "cheer") {
    const bottom = mood === "cheer" ? -.171 : -.142;
    face.form("#6a2024", [[bottom, .019, .01, .198], [bottom + .012, .046, .013, .2], [-.109, .081, .018, .198], [-.097, .086, .016, .196]]);
    face.oval("#fffaf1", 0, -.105, .21, .071, .013, .009, 0, 0, 18);
    if (mood === "cheer") face.oval("#f07874", 0, -.152, .211, .04, .013, .008);
  } else {
    const smile = glasses ? .116 : .122;
    face.seam("#631d20", .008, [-.066, -.099, .191], [-.039, -smile + .006, .201], [0, -smile, .204], [.039, -smile + .006, .201], [.066, -.099, .191]);
    for (const s of sides) face.oval("#631d20", s * .066, -.099, .191, .008, .008, .008, 0, 0, 8);
  }
  const lids = eyes.finish(head);
  lids.position.y = .012;
  return { face, lids };
}

// The smile stays in the baked face. A small opening under the upper lip
// follows the loudness of each syllable and disappears between words.
export function speakingMouth(head: THREE.Object3D) {
  const lips = new Sculpture();
  lips.oval("#591922", 0, 0, 0, .056, .03, .01);
  lips.oval("#e27569", 0, -.017, .007, .027, .009, .004);
  const mouth = lips.finish(head);
  mouth.name = "speaking-mouth";
  mouth.visible = false;
  return (amount: number) => {
    mouth.visible = amount > .05;
    mouth.position.set(0, -.119 - .016 * amount, .211);
    mouth.scale.set(.8 + .2 * amount, amount, 1);
  };
}

function holly(b: Sculpture, x: number, y: number, z: number) {
  for (const s of sides) b.oval("#21523e", x + s * .036, y + .022, z, .024, .048, .012, -s * .85);
  for (const s of sides) b.oval("#b9152b", x + s * .016, y, z + .013, .019, .019, .018);
  b.oval("#e32435", x, y + .021, z + .02, .017, .017, .017);
}

function hairAndHat(b: Sculpture, id: string, color: string, look: Look) {
  const { style, hair, scarf } = look;
  const shine = tint(hair, "#d79a62", .06);
  b.oval(hair, 0, .067, -.067, .241, .227, .196, 0, 0, 20);
  b.oval(hair, 0, .177, -.009, .23, .128, .217, 0, 0, 20);
  if (style === "bob") b.oval(hair, 0, -.07, -.113, .265, .233, .16, 0, 0, 20);
  if (style === "bun" || id === "historian") {
    b.oval(scarf, 0, .27, -.108, .128, .035, .116);
    b.oval(hair, 0, .336, -.127, .13, .11, .119, 0, 0, 16);
    b.oval(shine, -.043, .357, -.08, .067, .086, .068, .33);
  }
  for (const s of sides) {
    b.oval(hair, s * .195, .094, .025, .044, .116, .097, s * .25);
    if (style === "bob") {
      b.oval(hair, s * .213, -.027, .012, .059, .196, .105, s * .08);
      b.oval(shine, s * .205, .042, .086, .032, .139, .046, s * .14);
    } else if (style === "braids") {
      for (let i = 0; i < 5; i++) {
        const r = .065 - i * .007;
        b.oval(i % 2 ? shine : hair, s * (.207 + .014 * (i % 2)), -.07 - .058 * i, -.054 + i * .029, r, r * 1.3, r, s * (i % 2 ? .5 : -.5));
      }
      b.oval(scarf, s * .213, -.28, .05, .055, .02, .055);
    }
  }
  if (style === "curls") {
    for (let i = 0; i <= 10; i++) {
      const a = .28 + i * .258;
      b.oval(i % 3 ? hair : shine, .197 * Math.cos(a), .205 * Math.sin(a), .161 * Math.sin(a), .069, .078, .063);
    }
  } else {
    b.oval(hair, -.065, .183, .152, .154, .064, .061, .35, -.22, 18);
    b.oval(shine, -.116, .187, .134, .116, .045, .06, .46, -.3, 16);
    b.oval(hair, .139, .155, .125, .101, .062, .06, -.72, .57, 16);
  }
  if (id === "sailor") {
    b.form(ivory, [[.188, .237, .225], [.23, .284, .266], [.278, .29, .275], [.316, .236, .23], [.331, .136, .16]], 24);
    b.form(navy, [[.166, .243, .233], [.214, .253, .244]], 24);
    b.oval(navy, 0, .168, .177, .222, .02, .163, 0, 0, 24);
    b.oval(gold, 0, .236, .269, .044, .044, .012);
    b.oval(navy, 0, .236, .279, .033, .033, .009);
    b.box(.01, .045, .008, 0, .238, .29, ivory);
    b.seam(ivory, .005, [-.023, .237, .289], [0, .218, .289], [.023, .237, .289]);
    b.box(.028, .007, .007, 0, .25, .29, ivory);
  } else if (id === "gardener") {
    b.oval("#e8b866", 0, .19, 0, .364, .034, .341, 0, 0, 24);
    b.form("#d6a052", [[.19, .252, .244], [.3, .223, .22], [.338, .184, .184]], 24);
    b.form(scarf, [[.208, .253, .242], [.251, .241, .234]], 24);
    holly(b, -.134, .245, .208);
  } else if (id === "texture") {
    for (let i = 0; i < 8; i++) b.oval(ivory, .167 * Math.cos(i * Math.PI / 4), .307, .162 * Math.sin(i * Math.PI / 4), .119, .116, .118);
    b.oval(ivory, 0, .319, 0, .2, .135, .18);
    b.form("#f3debd", [[.193, .244, .229], [.267, .25, .239]], 24);
  } else if (id === "guide" || id === "durable") {
    b.oval(id === "guide" ? "#e2ae6f" : "#755237", -.032, .253, -.015, .292, .115, .269, .15, 0, 24);
    b.oval(leather, -.05, .36, -.01, .027, .025, .026);
    b.form(leather, [[.18, .244, .23], [.211, .252, .238]], 22);
    if (id === "guide") holly(b, -.153, .224, .224);
  } else if (id === "merchant" || id === "formation") {
    const knit = id === "merchant" ? "#8e3335" : navy;
    b.oval(knit, 0, .241, -.015, .259, .168, .257, 0, 0, 24);
    b.form(knit, [[.156, .253, .237], [.174, .272, .265], [.23, .27, .26], [.244, .25, .244]], 24);
    b.form(scarf, [[.185, .274, .268], [.198, .274, .267]], 24);
    b.oval(ivory, -.012, .414, -.012, .057, .056, .056);
  } else if (id === "surface") {
    b.form(color, [[.166, .245, .221], [.217, .242, .229]], 24);
    b.oval(color, -.21, .185, .079, .069, .053, .054);
  } else holly(b, -.158, .164, .168);
}

function legs(b: Sculpture, look: Look) {
  const pants = look.style === "crop" ? navy : "#483843";
  for (const s of sides) {
    const ankle = .131 * s, z = s * .047;
    b.form(pants, [
      [.18, .076, .08, z, ankle], [.26, .085, .088, z, ankle], [.419, .079, .082, z + .017, ankle],
      [.483, .09, .093, z + .02, ankle], [.54, .087, .1, z + .024, ankle],
      [.76, .099, .104, .006, s * .092], [.893, .092, .104, 0, s * .089], [.921, .09, .098, 0, s * .085],
    ], 12);
    b.form(ink, [[.008, .094, .157, z + .047, ankle], [.042, .099, .16, z + .047, ankle]], 14);
    b.form(leather, [
      [.04, .098, .158, z + .046, ankle], [.084, .095, .154, z + .047, ankle], [.121, .089, .123, z + .02, ankle],
      [.149, .086, .087, z, ankle], [.24, .093, .094, z, ankle],
    ], 14);
    b.form("#8a4c2b", [[.204, .098, .101, z, ankle], [.251, .1, .101, z, ankle]], 12);
    b.box(.042, .027, .014, ankle + s * .039, .224, z + .09, gold, 0, 0, s * .41);
  }
}

function outfit(b: Sculpture, id: string, color: string, look: Look) {
  const { scarf, skin } = look;
  const trim = tint(color, "#22172a", .56);
  const apron = ["gardener", "texture", "structure", "mineral", "durable", "surface", "formation"].includes(id);
  const skirt = id === "historian" || id === "librarian" || id === "guide";
  if (skirt) b.form(trim, [[.492, .28, .211], [.538, .291, .222], [.8, .217, .158], [.884, .211, .153], [1, .178, .14]], 20);
  b.form(color, [
    [.807, .223, .163], [.843, .238, .172], [.972, .228, .16], [1.113, skirt ? .172 : .201, .144],
    [1.29, .212, .162, .005], [1.423, .246, .15], [1.484, .231, .121], [1.537, .132, .101],
  ], 20);
  b.form(skin, [[1.51, .095, .086], [1.657, .093, .086], [1.69, .13, .113]]);
  if (apron) {
    const cloth = id === "texture" ? ivory : id === "gardener" ? "#d09b54" : id === "surface" ? "#344860" : "#96512e";
    const piping = tint(cloth, ink, .28);
    b.form(cloth, [[.721, .26, .203], [.842, .254, .191], [1.131, .214, .157]], 16);
    b.box(.241, .281, .065, 0, 1.252, .147, cloth);
    for (const s of sides) {
      b.seam(cloth, .021, [.123 * s, 1.504, .071], [.133 * s, 1.428, .133], [.093 * s, 1.35, .164]);
      b.oval(gold, s * .093, 1.358, .187, .016, .016, .009);
    }
    b.form(piping, [[1.075, .227, .17], [1.126, .22, .169]]);
    b.box(.227, .153, .053, 0, .934, .179, piping);
    b.box(.229, .022, .036, 0, 1, .195, cloth);
    if (id === "gardener" || id === "mineral") {
      for (const s of sides) b.oval("#30653f", .07 * s, 1.044, .19, .029, .074, .019, -s * .57);
      for (let i = 0; i < 6; i++) b.oval(ivory, .033 * Math.cos(i * Math.PI / 3), 1.064 + .033 * Math.sin(i * Math.PI / 3), .219, .02, .022, .011);
      b.oval(gold, 0, 1.064, .23, .024, .024, .013);
    } else if (id !== "texture") {
      [ivory, scarf, gold].forEach((c, i) => b.box(.027, .101 + i * .013, .016, .028 * i, 1.04, .192, c, -.07 * i));
    }
  } else {
    b.form(trim, [[.817, .237, .175], [.847, .247, .18]]);
    for (let i = 0; i < 3; i++) {
      for (const s of id === "sailor" ? sides : [0]) b.oval(gold, .07 * s, 1.281 - .154 * i, [.168, .148, .161][i] - .008 * Math.abs(s), .017, .017, .01);
    }
    if (id === "librarian" || id === "guide") {
      b.seam(leather, .023, [.214, 1.475, .068], [.113, 1.344, .169], [0, 1.222, .184], [-.174, 1.041, .164]);
      b.box(.247, .2, .09, -.158, .951, .16, leather, -.08);
      b.box(.266, .098, .027, -.155, .997, .213, "#9f5326", -.08);
      b.box(.042, .041, .016, -.16, .961, .234, gold, -.08);
    }
  }
  // Wrapped winter scarf, with the second turn passing over the loose end.
  b.oval(tint(scarf, ink, .22), 0, 1.518, 0, .179, .064, .151, .107);
  b.oval(scarf, 0, 1.566, .014, .164, .055, .14, -.112);
  const depth = apron ? .201 : .157;
  b.seam(scarf, .044, [-.078, 1.51, .137], [-.107, 1.438, depth - .013], [-.118, 1.375, depth]);
  b.box(.089, .154, .045, -.125, 1.33, depth, scarf, -.105);
  for (const y of [1.271, 1.302]) b.box(.09, .012, .046, -.131, y, depth + .004, ivory, -.105);
  b.oval(scarf, -.074, 1.507, .134, .069, .061, .046);
  if (id === "sailor" || id === "merchant") {
    b.oval(gold, .117, 1.408, .137, .028, .033, .025);
    holly(b, .117, 1.408, .15);
  }
}

function arm(parent: THREE.Group, s: number, color: string, skin: string) {
  const sleeve = new Sculpture(), forearm = new Sculpture(), hand = new Sculpture();
  const upper = new THREE.Group(), elbow = new THREE.Group(), wrist = new THREE.Group();
  upper.position.set(.231 * s, 1.413, 0);
  elbow.position.y = -.265;
  wrist.position.y = -.241;
  upper.add(elbow);
  elbow.add(wrist);
  parent.add(upper);
  if (s > 0) wrist.name = "waving-hand";
  sleeve.form(color, [
    [-.308, .054, .058], [-.264, .081, .08], [-.147, .085, .091],
    [-.027, .099, .102], [.039, .08, .08], [.075, .042, .042], [.083, .01, .011],
  ], 12);
  sleeve.finish(upper);
  forearm.form(color, [[-.233, .061, .068], [-.176, .07, .073], [-.049, .081, .083], [.01, .079, .078], [.052, .048, .048]], 12);
  forearm.form(tint(color, ink, .5), [[-.248, .072, .072], [-.195, .077, .077]], 12);
  forearm.form(ivory, [[-.235, .074, .074], [-.223, .076, .076]], 12);
  forearm.finish(elbow);
  hand.oval(skin, 0, -.045, 0, .056, .075, .036);
  hand.oval(skin, s * .055, -.066, .011, .023, .049, .024, s * .61);
  for (let i = 0; i < 4; i++) {
    const offset = 1.5 - i;
    hand.oval(skin, s * offset * .029, -.109 + .003 * i, .003, .016, [.058, .068, .064, .049][i], .018, offset * .103 * s, 0, 8);
  }
  hand.finish(wrist);
  return (lift: number, wave: number, sway: number) => {
    upper.rotation.set(-.11 + .31 * lift, 0, s * (.155 + .024 * sway + lift * 1.89));
    elbow.rotation.set(-.258 + .164 * lift, 0, s * (-.19 + lift * (1.05 + .16 * wave)));
    wrist.rotation.set(.061, s * (-1.02 + 1.08 * lift), s * (.07 + lift * (.12 + .41 * wave)));
  };
}

export function buildPerson(parent: THREE.Group, id: string, color: string, mood: PersonMood = "idle") {
  const look = looks[id] ?? looks.guide;
  const lower = new Sculpture(), coat = new Sculpture();
  const figure = new THREE.Group(), torso = new THREE.Group(), head = new THREE.Group();
  figure.name = "figure";
  parent.add(figure);
  figure.add(torso);
  torso.add(head);
  const height = id === "sailor" || id === "durable" ? 1.045 : look.style === "braids" ? .956 : 1;
  const width = look.beard ? 1.15 : look.style === "crop" ? 1.09 : look.style === "bun" ? .948 : 1;
  figure.scale.set(width, height, width);
  head.scale.setScalar((1 + height / width) / 2);
  legs(lower, look);
  lower.finish(figure);
  outfit(coat, id, color, look);
  coat.finish(torso);
  head.position.set(0, 1.835, .015);
  const { face, lids } = portrait(head, look, mood);
  const speak = speakingMouth(head);
  hairAndHat(face, id, color, look);
  face.finish(head);
  const restingArm = arm(torso, -1, color, look.skin), greetingArm = arm(torso, 1, color, look.skin);
  const phase = (id.charCodeAt(0) + id.length * 5) * .41;
  let lift = 0;
  function update(t: number, dt: number, waving: boolean, speech = 0) {
    speak(speech);
    lift = THREE.MathUtils.damp(lift, waving ? 1 : 0, 6, dt);
    const breath = Math.sin(t * 1.76 + phase);
    const sway = Math.sin(t * 1.34 + phase);
    const wave = Math.sin(t * 6.65 + phase);
    torso.position.y = .008 * breath;
    torso.rotation.z = .009 * sway + .015 * lift;
    const tilt = mood === "puzzled" ? -.18 : mood === "happy" ? .085 : 0;
    head.rotation.set(.037 * breath + .018 * lift, .085 * sway * (1 - .75 * lift), tilt + .028 * sway + .05 * lift);
    const blink = (t + phase) % 4.37;
    lids.scale.y = Math.max(.06, Math.min(1, Math.abs(blink - 2) / .11));
    restingArm(0, 0, sway);
    greetingArm(lift, wave, -sway);
  }
  update(0, 0, false);
  return { update };
}

// The passing crowd wears the same tailored coats and scarves as the residents.
// Build each outfit just once. Its copies share geometry, with pivots at the
// joints so the legs can bend and each boot can stay flat during a step.
export function walkingOutfit(look: Look, color: string, hat?: "knit" | "beret") {
  const parts = new THREE.Group();
  const { face, lids } = portrait(parts, look, "happy");
  hairAndHat(face, hat === "knit" ? "merchant" : hat === "beret" ? "guide" : "visitor", color, look);
  const coat = new Sculpture(), sleeve = new Sculpture(), glove = new Sculpture();
  const thigh = new Sculpture(), shin = new Sculpture(), boot = new Sculpture();
  outfit(coat, "visitor", color, look);
  sleeve.form(color, [[-.32, .05, .055], [-.265, .08, .08], [-.04, .1, .1], [.04, .075, .08], [.08, .025, .023]], 10);
  glove.form(color, [[-.24, .071, .074], [-.05, .081, .085], [.04, .061, .065]], 10);
  glove.form(ivory, [[-.25, .077, .077], [-.21, .079, .079]], 10);
  glove.oval(look.scarf, 0, -.315, 0, .062, .095, .059);
  glove.oval(look.scarf, 0, -.3, .062, .04, .051, .031);
  thigh.form(navy, [[-.45, .071, .072], [-.4, .09, .09], [-.11, .103, .111], [.06, .093, .103]], 10);
  shin.form(navy, [[-.39, .071, .075], [-.23, .087, .09], [0, .09, .091], [.05, .066, .065]], 10);
  shin.form(leather, [[-.407, .089, .092], [-.27, .094, .098]], 10);
  shin.form("#b2693e", [[-.278, .097, .102], [-.235, .1, .104]], 10);
  boot.form(ink, [[-.11, .094, .157, .047], [-.079, .099, .16, .047]], 12);
  boot.form(leather, [[-.081, .098, .158, .046], [-.031, .094, .154, .047], [.045, .09, .095]], 12);
  return {
    face: face.finish(parts), lids, coat: coat.finish(parts),
    sleeve: sleeve.finish(parts), glove: glove.finish(parts),
    thigh: thigh.finish(parts), shin: shin.finish(parts), boot: boot.finish(parts),
  };
}
