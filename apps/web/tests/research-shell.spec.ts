import { expect, test } from "@playwright/test";

const routes = [
  ["/today", "Today"],
  ["/matches/fixture-test", "Match"],
  ["/teams/team-test", "Team"],
  ["/lab", "Lab"],
  ["/backtests", "Backtests"],
  ["/performance", "Performance"],
  ["/data", "Data"],
  ["/settings", "Settings"],
] as const;

for (const [path, title] of routes) {
  test(`${title} opens in the research workspace`, async ({ page }) => {
    const runtimeErrors: string[] = [];
    page.on("pageerror", (error) => runtimeErrors.push(error.message));
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: title, level: 1, exact: true })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Awaiting data");
    await expect(page.getByRole("navigation", { name: "Research" })).toBeVisible();
    expect(runtimeErrors).toEqual([]);
  });
}

test("mobile research navigation opens another workspace page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/today");

  const link = page.getByRole("navigation", { name: "Research" })
    .getByRole("link", { name: "Backtests", exact: true });
  await expect(link).toBeVisible();
  expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await link.focus();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL("/backtests");
  await expect(page.getByRole("heading", { name: "Backtests", level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
});
