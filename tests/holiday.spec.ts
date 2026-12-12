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
