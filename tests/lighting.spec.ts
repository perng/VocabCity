import { expect, test } from "@playwright/test";

test.use({ timezoneId: "Asia/Taipei" });

test("city lights follow the local clock until the visitor switches them", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("vocabhall.locale.v1", ""));
  // Taiwan local time differs from UTC at both of these boundaries.
  const setTime = async (time: string) => {
    await page.clock.setFixedTime(new Date(`2026-12-12T${time}:00+08:00`));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  };
  const assertLight = async (night: boolean) => {
    const label = night ? "Switch to daylight" : "Switch to evening light";
    await expect(page.getByRole("button", { name: label })).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const city = (window as any).__museum;
      return [city?.starDome.visible, city?.festiveGlow.visible];
    })).toEqual([night, night]);
  };

  await page.clock.setFixedTime(new Date("2026-12-12T04:59:00+08:00"));
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start exploring", exact: true });
  await expect(start).toBeVisible();
  await assertLight(true);
  await start.click();
  await setTime("05:00");
  await assertLight(false);
  await setTime("17:59");
  await assertLight(false);
  await setTime("18:00");
  await assertLight(true);

  await page.getByRole("button", { name: "Switch to daylight" }).click();
  await setTime("22:00");
  await assertLight(false);
  await page.reload();
  await expect(start).toBeVisible();
  await assertLight(true);
});
