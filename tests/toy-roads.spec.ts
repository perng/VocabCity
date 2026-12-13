import { expect, test } from "@playwright/test";
import { Box3, Raycaster, Scene, Vector3 } from "three";
import { CityLife } from "../src/ambient";
import { holidayTrees } from "../src/holiday";
import { CITY, ENTRY, LANE_COUNT, lanePoint, withinGrounds } from "../src/layout";
import { RESIDENTS } from "../src/residents";
import { addToyRoads } from "../src/toyRoads";

test("toy trains turn coach by coach, roll their wheels and never intercept exhibit clicks", () => {
  const scene = new Scene(), life = new CityLife(scene);
  addToyRoads(scene, life);
  const viewer = new Vector3(ENTRY.x, 1.78, ENTRY.z);
  const engine = scene.getObjectByName("toy-locomotive")!;
  const coach = scene.getObjectByName("toy-coach")!;
  const bus = scene.getObjectByName("toy-bus")!;
  const wheel = bus.getObjectByName("axle")!;
  const start = engine.position.clone(), rotation = wheel.rotation.x;
  expect(start.distanceTo(viewer)).toBeLessThan(9);
  expect(Math.abs(engine.rotation.y - coach.rotation.y)).toBeGreaterThan(.2);
  for (const car of [engine, coach, bus]) {
    expect(new Box3().setFromObject(car, true).max.y).toBeLessThan(viewer.y);
    const above = car.position.clone().setY(3);
    expect(new Raycaster(above, new Vector3(0, -1, 0)).intersectObject(car)).toHaveLength(0);
  }
  // A reduced-motion visitor still sees the toys, parked in their starting positions.
  life.follow(viewer);
  expect(engine.visible).toBe(true);
  expect(engine.position.equals(start)).toBe(true);
  expect(wheel.rotation.x).toBe(rotation);
  for (let i = 0; i < 50; i++) life.step(i / 20, .05, viewer);
  expect(engine.position.distanceTo(start)).toBeGreaterThan(6);
  expect(wheel.rotation.x).toBeGreaterThan(rotation + 2 * Math.PI);
  expect(engine.position.distanceTo(coach.position)).toBeCloseTo(2.26, 1);
});

test("the parade clears residents, trees and water along its whole circuit", () => {
  const scene = new Scene(), life = new CityLife(scene);
  addToyRoads(scene, life);
  const viewer = new Vector3(0, 1.78, -24);
  const engine = scene.getObjectByName("toy-locomotive")!;
  const obstacles = [
    ...RESIDENTS.map(r => ({ ...r, radius: .65 })),
    ...holidayTrees.map(t => ({ ...t, radius: 2.68 * t.scale })),
    { ...CITY.square.fountain, radius: 3.5 },
    { ...CITY.cathedralSquare.statue, radius: CITY.cathedralSquare.statue.r },
  ];
  let clearance = Infinity, north = Infinity;
  for (let i = 0; i < 900; i++) {
    life.step(i / 10, .1, viewer);
    const { x, z } = engine.position;
    north = Math.min(north, z);
    for (const obj of obstacles) clearance = Math.min(clearance, Math.hypot(x - obj.x, z - obj.z) - obj.radius);
    if (!withinGrounds(x, z)) throw new Error(`Parade off road at ${x}, ${z}`);
  }
  expect(north).toBeLessThan(CITY.cathedralSquare.statue.z);
  expect(clearance).toBeGreaterThan(.85);
  const cars = scene.children.filter(o => o.name === "toy-bus");
  for (let lane = 0; lane < LANE_COUNT; lane++) {
    const p = lanePoint(lane, 0);
    viewer.set(p.x, 1.78, p.z);
    // At the hairpin ends the bus may be out of sight. Let a full loop pass.
    let passes = false;
    for (let t = 0; t < 170 && !passes; t++) {
      life.step(t, 1, viewer);
      passes = cars.some(o => o.visible && o.position.distanceTo(viewer) < 5);
    }
    expect(passes, `No service through lane ${lane}`).toBe(true);
  }
});
