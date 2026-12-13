import { expect, test } from "@playwright/test";
import { Raycaster, Scene, Vector3 } from "three";
import { CityLife } from "../src/ambient";
import { CITY, LANE_HALF, LANE_ZS } from "../src/layout";
import { addToyBoats } from "../src/toyBoats";

test("toy boats stay afloat, turn before bridges, and let clicks through", () => {
  const scene = new Scene(), life = new CityLife(scene);
  addToyBoats(scene, life);
  const boats = scene.children.filter(o => o.name.startsWith("toy-boat:"));
  const start = boats.map(o => o.position.clone());
  expect(new Set(boats.map(o => o.userData.water))).toEqual(new Set(["pond", "sea", "canal"]));
  life.follow(new Vector3(0, 1.78, 58));
  for (const [i, boat] of boats.entries()) {
    expect(boat.position.equals(start[i])).toBe(true);
    const overhead = boat.position.clone().setY(6);
    expect(new Raycaster(overhead, new Vector3(0, -1, 0)).intersectObject(boat)).toHaveLength(0);
  }
  const { pond } = CITY.park;
  const bridges = [CITY.canal.z1 - 2, ...LANE_ZS, CITY.canal.z0 + 2];
  const viewers = [new Vector3(0, 1.78, 52), new Vector3(pond.x, 1.78, pond.z),
    ...bridges.map(z => new Vector3(0, 1.78, z))];
  const moved = new Set();
  for (let tick = 0; tick < 600; tick++) {
    life.step(tick / 4, .25, viewers[tick % viewers.length]);
    for (const [i, boat] of boats.entries()) {
      const { x, y, z } = boat.position;
      if (boat.position.distanceTo(start[i]) > 2) moved.add(i);
      const error = () => new Error(boat.name + " ran aground at " + [x, y, z].join(", "));
      if (boat.userData.water === "pond") {
        if (Math.hypot((x - pond.x) / pond.rx, (z - pond.z) / pond.rz) > .65 || Math.abs(y - .05) > .05) throw error();
      } else if (boat.userData.water === "canal") {
        if (Math.abs(x) > CITY.canal.x - 1.5 || Math.abs(y + 1.1) > .05 ||
          bridges.some(bridge => Math.abs(z - bridge) < LANE_HALF + 1.5)) throw error();
      } else if (z < CITY.seaEdge + 3 || Math.abs(y + .6) > .09 ||
        (x > CITY.mole.x0 - 3 && x < CITY.mole.x1 + 3)) throw error();
    }
  }
  expect(moved.size).toBe(boats.length);
  life.dispose();
});
