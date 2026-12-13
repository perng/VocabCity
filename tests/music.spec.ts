import { expect, test } from "@playwright/test";

test("holiday music plays after entry, pauses offscreen and remembers a separate mute choice", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem("vocabhall.locale.v1", "");
    // Isolate the carols from the independently unlocked greeting channel.
    localStorage.setItem("vocabhall.voices.v1", "off");
    // Tap the actual Web Audio output so a button that only changes its label can't pass.
    window.AudioContext = class extends AudioContext {
      private meter = this.createAnalyser();
      constructor() {
        super();
        this.meter.connect(super.destination);
        const data = new Float32Array(this.meter.fftSize);
        (window as any).readMusic ??= () => {
          this.meter.getFloatTimeDomainData(data);
          return { state: this.state, peak: Math.max(...data) };
        };
      }
      get destination() { return this.meter as unknown as AudioDestinationNode; }
    };
  });
  const read = () => page.evaluate(() => (window as any).readMusic?.());
  const start = page.getByRole("button", { name: "Start exploring", exact: true });
  await page.goto("/");
  await expect(start).toBeVisible();
  expect(await read()).toBeUndefined();
  await start.click();
  await expect.poll(async () => (await read())?.peak).toBeGreaterThan(.01);

  const hidden = (value: boolean) => page.evaluate((hide) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hide });
    document.dispatchEvent(new Event("visibilitychange"));
  }, value);
  await hidden(true);
  await expect.poll(async () => (await read()).state).toBe("suspended");
  await hidden(false);
  await expect.poll(async () => (await read()).state).toBe("running");

  await page.getByRole("button", { name: "Mute holiday music" }).click();
  await expect.poll(async () => (await read()).state).toBe("suspended");
  await expect(page.getByRole("button", { name: "Play ambience" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Turn off sound effects" })).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await start.click();
  expect(await read()).toBeUndefined();
  const play = page.getByRole("button", { name: "Play holiday music" });
  await expect(play).toHaveAttribute("aria-pressed", "false");
  await play.click();
  await expect.poll(async () => (await read())?.peak).toBeGreaterThan(.01);
});
