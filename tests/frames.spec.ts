import { expect, test } from "@playwright/test";
import collection from "../src/collection.json" with { type: "json" };
import { frameFor } from "../src/frames";
import { freestanding, ROOT_START } from "../src/layout";

test("each room mixes frame designs and murals are always frameless", () => {
  const rooms = collection.rooms.map(() => new Set<string>()), duplicates: string[] = [];
  for (const exhibit of collection.exhibits) {
    const style = frameFor(exhibit);
    if (exhibit.artwork.mural) {
      expect(style).toBeNull();
      continue;
    }
    if (!style || rooms[exhibit.room].has(style)) duplicates.push(exhibit.word);
    if (style) rooms[exhibit.room].add(style);
  }
  expect(duplicates).toEqual([]);
  expect(new Set(rooms.flatMap(room => [...room])).size).toBe(8);
});

test("frame trim opens the matching study card and remains after a learned check", async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => localStorage.setItem("vocabhall.locale.v1", ""));
  await page.goto("/");
  await page.getByRole("button", { name: "Start exploring", exact: true }).click();
  await page.evaluate(() => {
    const museum = (window as any).__museum;
    museum.goToExhibit(museum.options.exhibits[0]);
  });
  await page.waitForFunction(() => !(window as any).__museum.transition);
  const { x, y, style, materialCount } = await page.evaluate(() => {
    const m = (window as any).__museum;
    const materials = new Set(), rails: any[] = [];
    m.scene.traverse((o: any) => {
      if (o.userData.frameStyle && o.material.map) {
        rails.push(o);
        materials.add(o.material);
      }
    });
    const trim = rails.find(o => o.userData.target.exhibit.word === "serene");
    const point = trim.localToWorld(trim.position.clone().set(1.2, 0, .216)).project(m.camera);
    const rect = m.renderer.domElement.getBoundingClientRect();
    return { x: rect.x + (point.x + 1) * rect.width / 2, y: rect.y + (1 - point.y) * rect.height / 2,
      style: trim.userData.frameStyle, materialCount: materials.size };
  });
  expect(materialCount).toBe(8);
  await page.mouse.click(x, y);
  const art = page.locator(".artwork-zoom");
  await expect(art).toHaveAttribute("data-frame", style);
  await page.getByRole("checkbox", { name: "Learned: serene", exact: true }).check();
  await expect(page.locator(".exhibit-art")).toHaveAttribute("data-checked", "true");
  await expect(art).toHaveAttribute("data-frame", style);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^The collection/ }).click();
  const cards = page.locator(".collection-art");
  await expect(cards.first()).toHaveAttribute("data-frame", style);
  await expect(cards.nth(1)).not.toHaveAttribute("data-frame", /.+/);
  expect(await cards.first().evaluate(card => getComputedStyle(card, "::after").backgroundImage)).toContain("data:image/png");
});

test("landmark viewing positions leave the frame corners, crest and checkbox clear", async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForFunction(() => (window as any).__museum?.frameMounts);
  const distances = Array.from({ length: ROOT_START }, (_, i) => freestanding(i) ? 4.3 : 4.9);
  const { blocked, count } = await page.evaluate(distances => {
    const m = (window as any).__museum;
    const blocked: string[] = [];
    let count = 0;
    const ray = new m.raycaster.constructor();
    ray.camera = m.camera;
    m.scene.updateMatrixWorld();
    const walls: any[] = [];
    m.scene.traverse((part: any) => {
      if (part.isMesh && !part.material.transparent && !part.userData.target) walls.push(part);
    });
    m.scene.traverse((rail: any) => {
      if (!rail.userData.frameStyle || !rail.material.map) return;
      const display = rail.parent, { exhibit, area } = rail.userData.target;
      if (area >= distances.length) return;
      count++;
      const eye = display.position.clone().setY(1.78);
      eye.addScaledVector(display.getWorldDirection(eye.clone()), distances[area]);
      for (const [x, y] of [[0, 4.96], [-1.2, 4.68], [1.2, 4.68], [1.65, 4.32]]) {
        const point = display.localToWorld(eye.clone().set(x, y, .2));
        ray.far = point.distanceTo(eye) - .05;
        ray.set(eye, point.sub(eye).normalize());
        if (ray.intersectObjects(walls, false).length) blocked.push(exhibit.word + " at " + [x, y]);
      }
    });
    return { blocked, count };
  }, distances);
  expect(count).toBe(collection.exhibits.filter(e => e.room < ROOT_START && !e.artwork.mural).length);
  expect(blocked).toEqual([]);
});
