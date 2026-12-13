import { expect, test } from "@playwright/test";
import { Box3, Mesh, PerspectiveCamera, Raycaster, Scene, Vector3 } from "three";
import { CityLife } from "../src/ambient";
import { ENTRY, LANE_COUNT, lanePoint, withinGrounds } from "../src/layout";
import { addWalkers } from "../src/walkers";

test("walking companions take grounded steps, allow clicks through and stand still with reduced motion", () => {
  const scene = new Scene(), life = new CityLife(scene);
  addWalkers(scene, life);
  const viewer = new Vector3(ENTRY.x, 1.78, ENTRY.z);
  const family = scene.children.filter(o => o.position.distanceTo(viewer) < 6);
  expect(family).toHaveLength(3);
  const [adult, child] = family;
  expect(adult.scale.x).toBeGreaterThan(child.scale.x);
  scene.updateMatrixWorld();
  const ray = new Raycaster(viewer, adult.position.clone().setY(1).sub(viewer).normalize());
  expect(ray.intersectObjects(family)).toEqual([]);
  const start = adult.position.clone();
  const standing = new Box3().setFromObject(adult, true).max.y;
  expect(life.follow(viewer)).toBe(false);
  expect(adult.position.equals(start)).toBe(true);

  const boots: Mesh[] = [];
  adult.traverse(o => { if (o instanceof Mesh && o.name === "boot") boots.push(o); });
  expect(boots).toHaveLength(2);
  const heights = new Box3();
  let maxLift = 0;
  for (let i = 0; i < 30; i++) {
    life.step(i / 30, 1 / 30, viewer);
    scene.updateMatrixWorld();
    const soles = boots.map(boot => heights.setFromObject(boot, true).min.y);
    expect(Math.min(...soles)).toBeCloseTo(adult.position.y, 3);
    maxLift = Math.max(maxLift, ...soles);
  }
  expect(maxLift).toBeGreaterThan(.09);
  expect(adult.position.distanceTo(start)).toBeCloseTo(.95);
  expect(new Box3().setFromObject(adult, true).max.y).toBeLessThan(standing);
  life.dispose();
});

test("each district gets walkers on solid ground using a small pool of figures", () => {
  const scene = new Scene(), life = new CityLife(scene);
  addWalkers(scene, life);
  let peak = 0;
  const streets = [{ x: 0, z: 30 }, { x: 0, z: -30 }, { x: 0, z: -90 }, { x: 0, z: -165 }];
  for (let lane = 0; lane < LANE_COUNT; lane++) {
    for (const offset of [-100, -32, 32, 100]) streets.push(lanePoint(lane, offset));
  }
  for (let time = 0; time < 240; time += 6) {
    life.step(time, 6, new Vector3());
    for (const { x, z } of streets) {
      life.follow(new Vector3(x, 1.78, z));
      const visible = scene.children.filter(o => o.visible);
      peak = Math.max(peak, visible.length);
      if (x === 0) expect(visible.length).toBeGreaterThan(0);
      for (const { position } of visible) {
        if (!withinGrounds(position.x, position.z)) throw new Error(`Walker outside city at ${position.x}, ${position.z}`);
      }
    }
  }
  // Sixteen outfits share geometry. Track both the busiest street and the
  // total number of pooled bodies across all of these visits.
  expect(peak).toBeLessThanOrEqual(16);
  expect(scene.children.length).toBeLessThanOrEqual(26);
  life.dispose();
});

function watchParty(start: Vector3, end: Vector3) {
  const scene = new Scene(), life = new CityLife(scene);
  const camera = new PerspectiveCamera(68, 1.6, .08, 330);
  const direction = end.clone().sub(start).normalize();
  camera.position.copy(start).addScaledVector(direction, -5).setY(1.78);
  camera.lookAt(end.x, camera.position.y, end.z);
  const walls: Box3[] = [];
  addWalkers(scene, life, { camera, walls, speech: () => null });
  // Meshes may be borrowed by other walkers while the party is hidden.
  const party = scene.children.find(o => o.position.distanceTo(start) < 2)!.userData.party;
  const members = () => scene.children.filter(o => o.visible && o.userData.party === party)
    .sort((a, b) => a.userData.member - b.userData.member);
  let time = 0;
  const step = () => {
    time += .1;
    life.step(time, .1, camera.position);
    return members();
  };
  return { camera, direction, walls, life, members, step };
}

test("the family and four friends stay together, walk forward and wait while watched", () => {
  for (const { start, end, size } of [
    // The family crosses the usual 49 m pool boundary before reaching the far quay.
    { start: new Vector3(0, 0, 52.6), end: new Vector3(-60, 0, 52.6), size: 3 },
    { start: new Vector3(9.35, 0, 25), end: new Vector3(9.35, 0, 38), size: 4 },
  ]) {
    const { direction, members, step, life } = watchParty(start, end);
    const initial = members().map(o => o.position.clone());
    expect(initial).toHaveLength(size);
    for (const [i, pos] of initial.entries()) for (const other of initial.slice(i + 1)) {
      expect(pos.distanceTo(other)).toBeGreaterThan(.75);
      expect(pos.distanceTo(other)).toBeLessThan(2.2);
    }

    let travel = 0;
    // Both routes end well before this. Looking at the destination must keep
    // everyone there even once the normal respawn delay would have elapsed.
    for (let frame = 0; frame < 800; frame++) {
      const group = step();
      if (group.length !== size) throw new Error("Party disappeared or split at frame " + frame);
      const next = group[0].position.clone().sub(initial[0]).dot(direction);
      if (next < travel || next - travel > .13) throw new Error("Party reversed or jumped at frame " + frame);
      for (const [i, member] of group.entries()) {
        if (member.position.distanceTo(initial[i].clone().addScaledVector(direction, next)) > .001)
          throw new Error("Companions lost pace at frame " + frame);
        if (member.getWorldDirection(new Vector3()).dot(direction) < .999)
          throw new Error("Walker turned around at frame " + frame);
      }
      travel = next;
    }
    expect(travel).toBeCloseTo(start.distanceTo(end), 0);
    life.dispose();
  }
});

test("the whole party must be out of sight at both ends before returning", () => {
  const start = new Vector3(9.35, 0, 25), end = new Vector3(9.35, 0, 38);
  const { walls, camera, step, life } = watchParty(start, end);
  for (let i = 0; i < 200; i++) step();

  // A narrow pillar blocks the middle of the group, leaving the edges visible.
  const wall = new Box3(new Vector3(9, 0, 31), new Vector3(9.7, 4, 32));
  walls.push(wall);
  expect(step()).toHaveLength(4);
  wall.expandByVector(new Vector3(3, 0, 0));
  expect(step()).toHaveLength(0);

  // Watch the departure point through the full respawn delay.
  camera.lookAt(9.35, camera.position.y, 14);
  for (let i = 0; i < 150; i++) {
    if (step().length) throw new Error("Party appeared in front of the camera");
  }
  camera.lookAt(end.x, camera.position.y, end.z);
  const returned = step();
  expect(returned).toHaveLength(4);
  expect(returned.every(o => o.position.z < camera.position.z - 3)).toBe(true);
  const z = returned[0].position.z;
  expect(step()[0].position.z - z).toBeCloseTo(.107, 3);
  life.dispose();
});
