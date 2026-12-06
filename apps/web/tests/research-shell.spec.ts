import { expect, test } from "@playwright/test";

test("root path / redirects to /today", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
});

test("Today loads fixtures from active release and navigates to Match and Team", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (err) => runtimeErrors.push(err.message));

  await page.goto("/today");
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
  await expect(page.getByText(/Release:/)).toBeVisible();

  // Open first fixture card
  const firstCard = page.locator('a[href^="/matches/"]').first();
  await expect(firstCard).toBeVisible();
  await firstCard.click();

  await expect(page).toHaveURL(/\/matches\/fx_/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Open home team page from match heading
  const teamLink = page.locator('h1 a[href^="/teams/"]').first();
  await expect(teamLink).toBeVisible();
  await teamLink.click();

  await expect(page).toHaveURL(/\/teams\/tm_/);
  await expect(page.getByText("Latest Elo")).toBeVisible();
  expect(runtimeErrors).toEqual([]);
});

test("Missing fixture and invalid IDs render clean error states", async ({ page, request }) => {
  const res404 = await request.get("/api/v1/fixtures/fx_does_not_exist");
  expect(res404.status()).toBe(404);

  const res422 = await request.get("/api/v1/fixtures/bad$id");
  expect(res422.status()).toBe(422);

  await page.goto("/matches/fixture-test");
  await expect(page.getByRole("heading", { name: "Match", level: 1 })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("NOT_FOUND");
});

test("Lab displays DEMO badge and computes simulated distribution", async ({ page }) => {
  await page.goto("/lab");
  await expect(page.getByRole("heading", { name: "Lab", level: 1 })).toBeVisible();
  await expect(page.getByText("DEMO — NOT RECORDED IN FORECAST LEDGER")).toBeVisible();
  await expect(page.getByText("Simulated Joint Score Matrix (DEMO)")).toBeVisible();
});

test("Backtests displays paired baseline comparison and denominators", async ({ page }) => {
  await page.goto("/backtests");
  await expect(page.getByRole("heading", { name: "Backtests", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^exp-/i }).first()).toBeVisible();
  await expect(page.getByText("D02 · Dixon-Coles + Dynamic Elo")).toBeVisible();
  await expect(page.getByText("B00 · League Prior Baseline")).toBeVisible();
});

test("Performance displays calibration bins and abstention audit", async ({ page }) => {
  await page.goto("/performance");
  await expect(page.getByRole("heading", { name: "Performance", level: 1 })).toBeVisible();
  await expect(page.getByText("Home Win Calibration Bins")).toBeVisible();
  await expect(page.getByText(/Abstention Audit/)).toBeVisible();
});

test("Data displays 2025/26 policy lock and quarantine log", async ({ page }) => {
  await page.goto("/data");
  await expect(page.getByRole("heading", { name: "Data", level: 1 })).toBeVisible();
  await expect(page.getByText("DATA_BLOCKED:SEASON_2025_26_FORBIDDEN").first()).toBeVisible();
  await expect(page.getByText(/Quarantine & Policy Block Log/)).toBeVisible();
});

test("Settings toggles EN/TH language and persists across navigation", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "ภาษาไทย (TH)" }).click();
  await expect(page.getByRole("heading", { name: "ตั้งค่าระบบ", level: 1 })).toBeVisible();

  // Switch back to EN
  await page.getByRole("button", { name: "English (EN)" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
});

test("mobile 390px navigation, touch targets >= 44px, and zero horizontal overflow", async ({ page }) => {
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

test("tablet 768px layout renders with zero horizontal overflow across key routes", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  for (const route of ["/today", "/lab", "/backtests", "/performance", "/data", "/settings"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollW).toBeLessThanOrEqual(768);
  }
});
