import { expect, test } from "@playwright/test";

test("root path / renders redesigned live football schedule, switches, and bilingual toggle", async ({ page }) => {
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
  await expect(page.getByRole("switch", { name: /เฉพาะคู่ที่ผ่านเกณฑ์/ })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "ค้นหาทีมหรือลีก" })).toBeVisible();

  // Toggle Picks-Only switch
  const picksSwitch = page.getByRole("switch", { name: /เฉพาะคู่ที่ผ่านเกณฑ์/ });
  await picksSwitch.click();
  await expect(picksSwitch).toHaveAttribute("aria-checked", "true");
  await picksSwitch.click();
  await expect(picksSwitch).toHaveAttribute("aria-checked", "false");

  // Toggle TH -> EN and back
  await page.getByRole("button", { name: "Switch to English", exact: true }).click();
  await expect(page.getByRole("button", { name: "Today", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Yesterday", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "เปลี่ยนเป็นภาษาไทย", exact: true }).click();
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

test("date arrows, return to today, search, pin watchlist, and league collapse work", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));

  await page.goto("/");

  // Navigate to yesterday -> Jump-to-Today button appears -> click it to snap back
  await page.getByRole("button", { name: "ย้อนกลับ 1 วัน", exact: true }).click();
  await expect(page.getByRole("button", { name: "เมื่อวาน", exact: true })).toHaveAttribute("aria-pressed", "true");
  const jumpTodayBtn = page.getByRole("button", { name: "กลับวันนี้", exact: true });
  await expect(jumpTodayBtn).toBeVisible();
  await jumpTodayBtn.click();
  await expect(page.getByRole("button", { name: "วันนี้", exact: true })).toHaveAttribute("aria-pressed", "true");

  // Pin first match if available on today's schedule
  const pinButtons = page.locator('button[aria-label^="ติดตาม "]');
  if ((await pinButtons.count()) > 0) {
    await pinButtons.first().click();
    await expect(page.getByRole("region", { name: "คู่ที่ติดตาม" })).toBeVisible();
    await page.getByRole("button", { name: "ล้างหมุด", exact: true }).click();
    await expect(page.getByRole("region", { name: "คู่ที่ติดตาม" })).toBeHidden();
  }

  // Collapse and expand first league section if present
  const leagueToggles = page.locator("button[aria-expanded]");
  if ((await leagueToggles.count()) > 0) {
    const firstLeague = leagueToggles.first();
    await firstLeague.click();
    await expect(firstLeague).toHaveAttribute("aria-expanded", "false");
    await firstLeague.click();
    await expect(firstLeague).toHaveAttribute("aria-expanded", "true");
  }

  // Quick search empty state + reset filters button
  const searchBox = page.getByRole("searchbox", { name: "ค้นหาทีมหรือลีก" });
  await searchBox.fill("zzz_no_such_team_xyz");
  await expect(page.getByText("ไม่พบคู่บอลที่ตรงกับตัวกรองหรือคำค้นหา")).toBeVisible();
  await page.getByRole("button", { name: "ล้างตัวกรองทั้งหมด", exact: true }).click();
  await expect(searchBox).toHaveValue("");

  expect(runtimeErrors).toEqual([]);
});

test("dual theme toggle persists across navigation to /picks", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: "สลับเป็นโหมดสว่าง", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  // Navigate to /picks via desktop Main nav and verify theme persists
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "สรุปทรรศนะ", exact: true }).click();
  await expect(page).toHaveURL("/picks");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("mobile 390px and tablet 768px layouts have touch targets >= 44px, bottom nav, and zero overflow", async ({
  page,
}) => {
  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");

    const todayBtn = page.getByRole("button", { name: "วันนี้", exact: true });
    await expect(todayBtn).toBeVisible();
    expect((await todayBtn.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    if (width === 390) {
      await expect(page.getByRole("navigation", { name: "Mobile Navigation" })).toBeVisible();
    }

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
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "สรุปทรรศนะ", exact: true }).click();
  await expect(page).toHaveURL("/picks");
  await expect(page.getByRole("heading", { name: /สรุปผลงาน/ })).toBeVisible();
  await expect(page.getByText("ผลงาน 1X2 ย้อนหลัง")).toBeVisible();
  await expect(page.getByText("ผลงาน ต่อ/รอง ย้อนหลัง")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
});

test("mobile fixtures open a shareable match with coverage and return to the same date", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/?date=2026-12-06");
  const fixture = page.getByRole("link", { name: "รายละเอียด Everton พบ Fulham" });
  await expect(fixture).toHaveAttribute("href", "/match/2026-12-06/401879212");
  await fixture.click();

  await expect(page.getByRole("heading", { name: "Everton พบ Fulham" })).toHaveCount(1);
  await expect(page.getByText(/งดทำนาย.*ABSTAIN/)).toBeVisible();
  await expect(page.getByText(/ความน่าจะเป็นจากราคาตลาด/)).toHaveCount(0);
  await expect(page.getByText("Thierno Barry", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "รายชื่อ", exact: true }).click();
  await expect(page.getByText("Jordan Pickford", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "สถิติ", exact: true }).click();
  await expect(page.getByRole("rowheader", { name: "ยิงเข้ากรอบ" })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("button", { name: "ติดตาม", exact: true }).click();
  await page.getByRole("link", { name: "กลับหน้ารายการ" }).click();
  await expect(page).toHaveURL("/?date=2026-12-06");
  await expect(page.getByRole("region", { name: "คู่ที่ติดตาม" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
