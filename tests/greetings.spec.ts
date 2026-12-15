import { expect, test, type Page } from "@playwright/test";
import greetings from "../src/greetings.json" with { type: "json" };
import { Encounters, type Neighbour } from "../src/useGreetings";

const lines = Object.values(greetings).flatMap(person => person.lines);

test("every greeting has a distinct recording and both captions", async ({ request }) => {
  expect(new Set(lines.map(line => line.id)).size).toBe(lines.length);
  for (const line of lines) {
    expect(line.en.trim(), line.id).toBeTruthy();
    expect(line.zh_TW.trim(), line.id).toBeTruthy();
    const response = await request.get(`/voices/${line.id}.mp3`);
    expect(response.headers()["content-type"], line.id).toContain("audio/");
    expect((await response.body()).byteLength, line.id).toBeGreaterThan(1000);
  }
});

test("a group speaks once per encounter and another visit uses a different line", () => {
  const encounters = new Encounters();
  const first: Neighbour = { id: "teal", party: 0, close: true, distance: 3, pan: .2 };
  const friend: Neighbour = { ...first, id: "amber", distance: 4 };
  const group = [friend, first];
  const chosen = encounters.choose(group, performance.now());
  expect(chosen).toBe(first);
  const visit = encounters.enter(chosen);
  visit.started();
  const now = performance.now();
  expect(encounters.choose([first, { ...friend, party: 1 }], now + 1000)).toBeUndefined();
  expect(encounters.choose([friend, { ...first, party: 2 }], now + 15000)).toBeUndefined();
  expect(encounters.choose(group, now + 60000)).toBeUndefined();
  encounters.choose([], now + 61000);
  expect(encounters.choose(group, now + 62000)).toBe(first);
  expect(encounters.enter(first).line.id).not.toBe(visit.line.id);
});

// Observe the real decoded buffer and its Web Audio stop time without replacing playback.
async function observeVoices(page: Page) {
  await page.addInitScript(() => {
    const clips: { audible: boolean; duration: number; stopped?: number }[] = [];
    (window as any).__voices = clips;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (!this.buffer || this.buffer.duration < 1) return;
      const began = this.context.currentTime;
      const clip = {
        audible: this.buffer.getChannelData(0).some(sample => Math.abs(sample) > .05),
        duration: this.buffer.duration,
        stopped: undefined as number | undefined,
      };
      clips.push(clip);
      const stop = this.stop.bind(this);
      this.stop = (when) => {
        clip.stopped = this.context.currentTime - began;
        stop(when);
      };
    };
  });
}

test("the harbour welcome has bilingual captions and stops for a vocabulary chat", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await observeVoices(page);
  const requests: string[] = [];
  page.on("request", r => { if (r.url().includes("/voices/")) requests.push(r.url().split("/").pop()!); });
  await page.goto("/");
  const start = page.getByRole("button", { name: "開始漫遊", exact: true });
  await expect(start).toBeVisible();
  await page.keyboard.press("Tab");
  // Allow two proximity samples with audio unlocked while the welcome card is still up.
  await page.waitForTimeout(650);
  expect(requests).toEqual([]);
  await start.click();
  const caption = page.locator(".greeting-caption");
  const hello = greetings.sailor.lines[0];
  await expect(caption).toContainText(hello.en);
  await expect(caption).toContainText(hello.zh_TW);
  await page.getByRole("button", { name: "聊聊吧， Luca", exact: true }).click();
  await expect(page.locator(".resident-dialog")).toBeVisible();
  await expect(caption).toHaveCount(0);
  expect(requests).toEqual([hello.id + ".mp3"]);
  const clips = await page.evaluate(() => (window as any).__voices);
  expect(clips).toHaveLength(1);
  expect(clips[0].audible).toBe(true);
  expect(clips[0].stopped).toBeLessThan(clips[0].duration);
});

test("voice mute persists independently of carols and restores English-only captions", async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => localStorage.setItem("vocabhall.locale.v1", ""));
  await observeVoices(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Mute greetings" }).click();
  const enable = page.getByRole("button", { name: "Play greetings" });
  await expect(enable).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await page.getByRole("button", { name: "Start exploring", exact: true }).click();
  await expect(enable).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Mute holiday music" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(650);
  expect(await page.evaluate(() => (window as any).__voices)).toEqual([]);
  await enable.click();
  const caption = page.locator(".greeting-caption");
  await expect(caption).toContainText(greetings.sailor.lines[0].en);
  await expect(caption.locator("small")).toHaveCount(0);
  await expect(caption).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__voices)).toHaveLength(1);
});

test("a walker can greet a stationary visitor, then falls silent in a hidden tab", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("vocabhall.locale.v1", ""));
  await observeVoices(page);
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start exploring", exact: true });
  await expect(start).toBeVisible();
  // Stand just outside greeting range, facing a westbound walker on the quay.
  await page.evaluate(() => {
    const city = (window as any).__city;
    const walker = city.scene.children.find((o: any) =>
      o.visible && o.name === "pedestrian" && o.position.z === 57.6 && o.position.x < -12);
    city.camera.position.set(walker.position.x - 5.3, 1.78, walker.position.z + .5);
    city.yaw = -Math.PI / 2;
    city.updateZones(true);
  });
  const response = page.waitForResponse(r => r.url().includes("/voices/") && r.ok());
  await start.click();
  const file = (await response).url().split("/").pop();
  const line = lines.find(line => line.id + ".mp3" === file);
  expect(line).toBeDefined();
  const caption = page.locator(".greeting-caption");
  await expect(caption).toContainText("Passerby");
  await expect(caption).toContainText(line!.en);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(caption).toHaveCount(0);
  const [clip] = await page.evaluate(() => (window as any).__voices);
  expect(clip.stopped).toBeLessThan(clip.duration);
});

test("Happysaur salutes first, tells a full story, then changes stories on a return visit", async ({ page }) => {
  test.setTimeout(75_000);
  await observeVoices(page);
  await page.goto("/");
  const start = page.getByRole("button", { name: "開始漫遊", exact: true });
  await expect(start).toBeVisible();
  const move = (near: boolean) => page.evaluate(close => {
    const city = (window as any).__city;
    city.camera.position.set(close ? 5.8 : 0, 1.78, 44);
    city.yaw = -.89;
    city.pitch = .1;
    city.updateZones(true);
    city.needsRender = true;
  }, near);
  await move(true);
  await start.click();
  const saluting = () => page.evaluate(() => (window as any).__city.saluteAt !== null);
  await expect.poll(saluting).toBe(true);
  const caption = page.locator(".greeting-caption");
  await page.waitForFunction(() => (window as any).__city.mascot.getObjectByName("saluting-hand").scale.x < .9);
  await expect(caption).toHaveCount(0);
  const story = greetings.mascot.lines;
  for (const line of story.slice(0, 3)) {
    await expect(caption).toContainText(line.en, { timeout: 8000 });
    await expect(caption.locator("b")).toHaveText("Happysaur");
    await expect(caption).toContainText(line.zh_TW);
  }
  await expect(caption).toHaveCount(0, { timeout: 6000 });
  expect(await page.evaluate(() => (window as any).__voices)).toHaveLength(3);
  await move(false);
  await expect.poll(saluting).toBe(false);
  await move(true);
  await expect(caption).toContainText(story[3].en);
  await move(false);
  await expect(caption).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__city.speech)).toBeNull();
});
