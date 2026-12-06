import { expect, test } from "@playwright/test";

test("root path / renders clean live football schedule and simple verdicts", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));

  const res = await page.goto("/");
  expect(res?.status()).toBe(200);

  await expect(page.getByText("meBall", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "เมื่อวาน" })).toBeVisible();
  await expect(page.getByRole("button", { name: "วันนี้" })).toBeVisible();
  await expect(page.getByRole("button", { name: "พรุ่งนี้" })).toBeVisible();
  await expect(page.getByRole("button", { name: /ทั้งหมด/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /กำลังเตะ/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /คู่น่าเชียร์/ })).toBeVisible();

  // Toggle TH -> EN and back
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByRole("button", { name: "Today", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Yesterday", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "TH", exact: true }).click();
  await expect(page.getByRole("button", { name: "วันนี้", exact: true })).toBeVisible();

  expect(runtimeErrors).toEqual([]);
});

test("/today redirects cleanly to /", async ({ page }) => {
  await page.goto("/today");
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("button", { name: "วันนี้", exact: true })).toBeVisible();
});

test("/api/v1/live/matches validates date parameter and returns structured schedule", async ({ request }) => {
  const bad = await request.get("/api/v1/live/matches?date=bad-date");
  expect(bad.status()).toBe(422);

  const ok = await request.get("/api/v1/live/matches?date=2026-12-06");
  expect(ok.status()).toBe(200);
  const body = await ok.json();
  expect(body.date).toBe("2026-12-06");
  expect(body.counts.total).toBeGreaterThan(0);
  expect(Array.isArray(body.matches)).toBe(true);
});

test("clicking Yesterday tab and roller arrow buttons fetches adjacent days without errors", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));

  await page.goto("/");
  await page.getByRole("button", { name: "ย้อนกลับ 1 วัน", exact: true }).click();
  await expect(page.getByRole("button", { name: "เมื่อวาน", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "ถัดไป 1 วัน", exact: true }).click();
  await expect(page.getByRole("button", { name: "วันนี้", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(runtimeErrors).toEqual([]);
});

test("mobile 390px and tablet 768px layouts have touch targets >= 44px and zero horizontal overflow", async ({ page }) => {
  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");

    const todayBtn = page.getByRole("button", { name: "วันนี้", exact: true });
    await expect(todayBtn).toBeVisible();
    expect((await todayBtn.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width);
  }
});

test("/picks displays track record summary, filters out SKIP matches, and navigates cleanly", async ({
  page,
  request,
}) => {
  const apiRes = await request.get("/api/v1/live/picks");
  expect(apiRes.status()).toBe(200);
  const apiJson = await apiRes.json();
  expect(Array.isArray(apiJson.picks)).toBe(true);
  for (const p of apiJson.picks) {
    expect(p.verdict.isRecommended).toBe(true);
  }

  await page.goto("/");
  await page.getByRole("link", { name: "สรุปทรรศนะ", exact: true }).click();
  await expect(page).toHaveURL("/picks");
  await expect(page.getByRole("heading", { name: /สรุปผลงาน/ })).toBeVisible();
  await expect(page.getByText("ผลงาน 1X2 ย้อนหลัง")).toBeVisible();
  await expect(page.getByText("ผลงาน ต่อ/รอง ย้อนหลัง")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
});
