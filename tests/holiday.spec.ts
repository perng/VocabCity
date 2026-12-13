import { expect, test } from "@playwright/test";
import { Box3, Group, Mesh, Raycaster, Scene, Texture, Vector3 } from "three";
import { buildHolidays, holidayTrees } from "../src/holiday";
import { DISTRICTS, displayScale, freestanding } from "../src/layout";
import { RESIDENTS } from "../src/residents";
import { MARKET_MISSIONS } from "../src/games";
import { buildPerson } from "../src/people";
import { buildMascot } from "../src/mascot";

test("Christmas decorations leave each landmark's viewing position and controls clear", () => {
  const scene = new Scene();
  buildHolidays(scene, new Texture());
  scene.updateMatrixWorld();
  const decorations: Mesh[] = [];
  scene.traverse(o => { if (o instanceof Mesh) decorations.push(o); });
  expect(decorations.length).toBeGreaterThan(0);
  for (const [room, district] of DISTRICTS.entries()) {
    if (district.indoor) continue;
    const scale = displayScale(room);
    for (const { x, z, yaw } of district.slots) {
      const front = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const eye = new Vector3(x, 1.78, z).addScaledVector(front, freestanding(room) ? 4.3 : 4.9);
      for (const tree of holidayTrees) {
        expect(Math.hypot(eye.x - tree.x, eye.z - tree.z), district.landmark).toBeGreaterThan(2.68 * tree.scale);
      }
      for (const [dx, height] of [[0, 2.85], [1.65, 4.32], [-1.06, 1.335]]) {
        const toTarget = new Vector3(x + dx * scale * front.z, height * scale, z - dx * scale * front.x).sub(eye);
        const ray = new Raycaster(eye, toTarget.clone().normalize(), 0, toTarget.length());
        expect(ray.intersectObjects(decorations, false), district.landmark).toHaveLength(0);
      }
    }
  }
});

test("residents and stallholders wave below their badges, and the 3D mascot stays below its greeting", () => {
  for (const person of [...RESIDENTS, ...MARKET_MISSIONS]) {
    const body = new Group();
    const pose = buildPerson(body, "id" in person ? person.id : person.word, person.color);
    const wrist = body.getObjectByName("waving-hand")!;
    const rest = wrist.getWorldPosition(new Vector3()).y;
    for (let i = 0; i < 30; i++) pose.update(i / 30, 1 / 30, true);
    expect(wrist.getWorldPosition(new Vector3()).y, person.name).toBeGreaterThan(rest + .6);
    expect(new Box3().setFromObject(body, true).max.y, person.name).toBeLessThan(2.47);
  }
  const model = new Group();
  const mascot = buildMascot(model);
  const rest = new Box3().setFromObject(model, true);
  expect(rest.max.z - rest.min.z).toBeGreaterThan(1);
  for (let i = 0; i < 30; i++) mascot.update(i / 30, 1 / 30, true);
  const waving = new Box3().setFromObject(model, true);
  expect(waving.max.y).toBeLessThan(3.64);
  expect(rest.equals(waving)).toBe(false);
});

test("the dinosaur lifts a hand to its brow, releases the salute and speaks with the recording", () => {
  const model = new Group(), mascot = buildMascot(model);
  const hand = model.getObjectByName("saluting-hand")!;
  const mouth = model.getObjectByName("story-mouth") as Mesh;
  const wrist = () => hand.getWorldPosition(new Vector3());
  const lowerLip = () => {
    const vertex = new Vector3();
    let y = Infinity;
    for (let i = 0; i < mouth.geometry.attributes.position.count; i++) {
      y = Math.min(y, mouth.getVertexPosition(i, vertex).y);
    }
    return y;
  };
  const smile = lowerLip();
  const wave = wrist();
  for (let frame = 0; frame <= 33; frame++) {
    mascot.update(frame / 20, .05, true, frame / 20);
    if (frame >= 11 && frame <= 22) {
      const pose = wrist();
      expect(pose.y).toBeGreaterThan(wave.y + .2);
      expect(pose.z).toBeGreaterThan(wave.z + .2);
      expect(new Box3().setFromObject(hand, true).max.y).toBeGreaterThan(2.6);
    }
    expect(new Box3().setFromObject(model, true).max.y).toBeLessThan(3.64);
  }
  expect(wrist().z).toBeCloseTo(wave.z);
  for (let i = 0; i < 10; i++) mascot.update(1.7 + i / 20, .05, true, undefined, 0);
  const pause = lowerLip();
  expect(pause).toBeGreaterThan(smile + .2);
  mascot.update(2.2, .05, true, undefined, .5);
  expect(lowerLip()).toBeCloseTo((smile + pause) / 2, 2);
  mascot.update(2.25, .05, true, undefined, 1);
  expect(lowerLip()).toBeCloseTo(smile);
  for (let i = 0; i < 10; i++) mascot.update(2.3 + i / 20, .05, true);
  expect(lowerLip()).toBeCloseTo(smile);
});
