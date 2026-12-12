import { test, expect } from '@playwright/test';
import { Group, Raycaster, Vector3 } from 'three';
import { HOUSE_POSITIONS, HOUSES_PER_LANE, ROOT_ROOM, ROOT_START, houseStyle } from '../src/layout';
import { buildTownhouse, townhouseDesign } from '../src/townhouses';
import { corsoRows } from '../src/corso';

test('each house has a distinct design and neighbours differ in paint and ornament', () => {
  const designs = new Set<string>();
  for (const { room } of HOUSE_POSITIONS) {
    const { shop, facade, crown, bay } = townhouseDesign(room);
    designs.add([shop, facade, crown, bay].join('/'));
    if (shop) expect(facade).not.toBe(townhouseDesign(room - 1).facade);
    if ((room - ROOT_START) % HOUSES_PER_LANE >= 2) {
      // Alternate plots face each other, so the next house along is two slots away.
      const previous = townhouseDesign(room - 2);
      expect(facade).not.toBe(previous.facade);
      expect(crown).not.toBe(previous.crown);
      expect(bay).not.toBe(previous.bay);
    }
  }
  expect(designs.size).toBe(HOUSE_POSITIONS.length);
  const corso = corsoRows.flat();
  expect(new Set(corso.map(h => h.plaster)).size).toBe(corso.length);
  expect(new Set(corso.map(h => [h.roof, h.window, h.sill].join('/'))).size).toBe(corso.length);
});

test('townhouse geometry keeps entrances and art clear, with ceilings only over shops', () => {
  const issues: string[] = [];
  for (const { room, setback } of HOUSE_POSITIONS) {
    const hall = new Group();
    buildTownhouse(hall, townhouseDesign(room), setback);
    const start = ROOT_ROOM.depth / 2 + setback + 1;
    for (const x of [-4.25, 0, 4.25]) {
      const ray = new Raycaster(new Vector3(x, 1.78, start), new Vector3(0, 0, -1), 0, start);
      if (ray.intersectObject(hall).length) issues.push(`house ${room} blocked at ${x}`);
    }
    const up = new Raycaster(new Vector3(0, 1.78, 0), new Vector3(0, 1, 0));
    if (!!up.intersectObject(hall).length !== (houseStyle(room) === 'shop')) issues.push(`house ${room} roof`);
    // At both caption and banner height, the gallery walls must extend just
    // behind the display planes without any trim projecting through them.
    for (const y of [.75, 6.19]) for (const x of [-1, 0, 1]) {
      const ray = new Raycaster(new Vector3(0, y, 0), new Vector3(x, 0, x ? 0 : -1));
      const hit = ray.intersectObject(hall)[0];
      const wall = (x ? ROOT_ROOM.width : ROOT_ROOM.depth) / 2;
      if (!hit || hit.distance <= wall - .22 || hit.distance > wall) issues.push(`house ${room} wall ${x} at height ${y}`);
    }
  }
  expect(issues).toEqual([]);
});
