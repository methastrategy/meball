import { expect, test } from "@playwright/test";
import { isValidMatchId, parseEspnSummaryPayload } from "../lib/live/matchDetail";

test.describe("meBall v3 Hybrid Split-Pane Workstation", () => {
  test("Desktop 1440x900: split-pane shell, Ctrl+K modal, dual theme, TH/EN, and inspector", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/", { waitUntil: "networkidle" });

    // 1. Topbar 3-tab navigation (Matches, Picks, Research)
    await expect(page.locator("header nav[aria-label='Main'] a")).toHaveCount(3);

    // 2. Top collapsible Step 2/3/4/5 Matrix Banner visible by default on desktop
    await expect(page.getByTestId("step-matrix-banner")).toBeVisible();

    // 3. Zero horizontal overflow
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowX).toBe(false);

    // 4. Dual Theme toggle (dark <-> light) — also confirms React hydration is live
    const html = page.locator("html");
    const initialTheme = await html.getAttribute("data-theme");
    const themeBtn = page.locator("header button[aria-label*='light' i], header button[aria-label*='สว่าง'], header button[aria-label*='dark' i], header button[aria-label*='มืด']").first();
    await themeBtn.click();
    const nextTheme = await html.getAttribute("data-theme");
    expect(nextTheme).not.toBe(initialTheme);

    // 5. Ctrl+K Quick Search modal opens & closes with Escape
    await page.keyboard.press("Control+k");
    const searchDialog = page.locator("div[role='dialog']");
    await expect(searchDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(searchDialog).toBeHidden();

    // 6. Language toggle (th <-> en)
    const initialLang = await html.getAttribute("lang");
    const langBtn = page.locator("header button").filter({ hasText: /^(EN|TH)$/ }).first();
    await langBtn.click();
    const nextLang = await html.getAttribute("lang");
    expect(nextLang).not.toBe(initialLang);

    // 7. If at least one match row exists, clicking it opens the slide-over Quant Drawer with 4 tabs
    const firstRowBtn = page.locator("[data-match-row] button").nth(1);
    if ((await firstRowBtn.count()) > 0) {
      await firstRowBtn.click();
      const drawer = page.locator("div[role='dialog']");
      await expect(drawer).toBeVisible();
      const tablist = drawer.locator("div[role='tablist']").first();
      await expect(tablist).toBeVisible();
      await expect(tablist.locator("button[role='tab']")).toHaveCount(4);
      // Switch to Matrix tab
      await tablist.locator("button[role='tab']").nth(1).click();
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
    }

    // 8. Navigate to /picks and verify cache freshness badge & zero overflow
    await page.goto("/picks", { waitUntil: "load" });
    await expect(page.getByTestId("cache-freshness-badge")).toBeVisible();
    const picksOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(picksOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
  });

  test("Mobile 390x844: zero overflow, 44px touch targets, 3-tab bottom bar, and inspector drawer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });

    // 1. Zero horizontal overflow on mobile
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowX).toBe(false);

    // 2. Mobile 3-tab bottom bar visible
    const mobileNav = page.locator("nav[aria-label='Mobile Navigation']");
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.locator("a")).toHaveCount(3);

    // 3. Touch targets meet 44x44px layout floor (check offsetWidth/offsetHeight so CSS scale() in 3D roller doesn't false-positive)
    const touchViolations = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll<HTMLElement>(".touch-target"));
      return els
        .map((el) => ({
          w: el.offsetWidth,
          h: el.offsetHeight,
          visible: el.offsetWidth > 0 && el.offsetHeight > 0,
        }))
        .filter((x) => x.visible && (x.w < 44 || x.h < 44));
    });
    expect(touchViolations).toEqual([]);

    // 4. If matches exist, clicking a visible mobile match row opens the drawer dialog and Escape closes it
    const firstRowBtn = page.locator("[data-match-row]:visible").first().locator("button").nth(1);
    if ((await firstRowBtn.count()) > 0) {
      await firstRowBtn.click();
      const drawer = page.locator("div[role='dialog']");
      await expect(drawer).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
    }
  });

  test("Match detail API validation & ESPN summary parser edge cases", async ({ request }) => {
    // 1. Strict ID validation
    expect(isValidMatchId("701234")).toBe(true);
    expect(isValidMatchId("fd-12345")).toBe(true);
    expect(isValidMatchId("")).toBe(false);
    expect(isValidMatchId("../etc")).toBe(false);
    expect(isValidMatchId("a".repeat(65))).toBe(false);

    const badRes = await request.get(`/api/v1/live/match/${"a".repeat(65)}`);
    expect(badRes.status()).toBe(400);
    const badJson = await badRes.json();
    expect(badJson.error?.code).toBe("INVALID_MATCH_ID");

    // 2. Non-ESPN ID returns graceful UNAVAILABLE without 1-hour cache poisoning
    const nonEspnRes = await request.get("/api/v1/live/match/fd-12345?league=EPL&status=FINISHED");
    expect(nonEspnRes.status()).toBe(200);
    expect(nonEspnRes.headers()["cache-control"]).not.toContain("3600");
    const nonEspnJson = await nonEspnRes.json();
    expect(nonEspnJson.provider).toBe("UNAVAILABLE");
    expect(nonEspnJson.unavailableReason).toBe("NON_ESPN_EVENT_ID");

    // 3. Deterministic ESPN summary parser test (including empty teamId collision guard & missing sections)
    const parsed = parseEspnSummaryPayload(
      "701234",
      "EPL",
      {
        header: {
          competitions: [
            {
              competitors: [
                { homeAway: "home", team: { id: "100" } },
                { homeAway: "away", team: { id: "200" } },
              ],
              status: { type: { shortDetail: "67'" } },
            },
          ],
        },
        gameInfo: {
          venue: { fullName: "Emirates Stadium" },
          attendance: 60250,
          officials: [{ displayName: "Michael Oliver" }],
        },
        keyEvents: [
          {
            type: { text: "Goal" },
            clock: { displayValue: "23'" },
            team: { id: "100" },
            participants: [{ athlete: { displayName: "Bukayo Saka" } }],
          },
          {
            type: { text: "Red Card" },
            clock: { displayValue: "55'" },
            team: { id: "200" },
            participants: [{ athlete: { displayName: "Away Defender" } }],
          },
        ],
        boxscore: {
          teams: [
            {
              team: { id: "200" },
              statistics: [
                { name: "possessionPct", label: "Possession", displayValue: "38%" },
                { name: "totalShots", label: "Shots", displayValue: "6" },
              ],
            },
            {
              team: { id: "100" },
              statistics: [
                { name: "possessionPct", label: "Possession", displayValue: "62%" },
                { name: "totalShots", label: "Shots", displayValue: "14" },
              ],
            },
          ],
        },
        rosters: [
          {
            homeAway: "home",
            formation: "4-3-3",
            team: { displayName: "Arsenal" },
            roster: [
              { athlete: { displayName: "David Raya" }, jersey: "22", position: { abbreviation: "GK" }, starter: true },
              { athlete: { displayName: "Bench Player" }, jersey: "15", position: { abbreviation: "DF" }, starter: false },
            ],
          },
        ],
      },
      "LIVE",
      "2026-12-14T12:00:00.000Z"
    );

    expect(parsed.provider).toBe("ESPN");
    expect(parsed.venue).toBe("Emirates Stadium");
    expect(parsed.officials).toEqual(["Michael Oliver"]);
    expect(parsed.events).toHaveLength(2);
    expect(parsed.events[0]).toMatchObject({ minute: "23'", teamSide: "HOME", type: "GOAL", player: "Bukayo Saka" });
    expect(parsed.events[1]).toMatchObject({ minute: "55'", teamSide: "AWAY", type: "RED_CARD" });
    expect(parsed.statistics[0]).toMatchObject({
      key: "possessionPct",
      homeValue: "62%",
      awayValue: "38%",
      homeNumeric: 62,
      awayNumeric: 38,
    });
    expect(parsed.lineups.home?.formation).toBe("4-3-3");
    expect(parsed.lineups.home?.starters).toHaveLength(1);
    expect(parsed.lineups.home?.substitutes).toHaveLength(1);
    expect(parsed.lineups.away).toBeNull();

    // 4. Empty header teamIds must NOT collide homeBox and awayBox onto boxTeams[0]
    const fallbackParsed = parseEspnSummaryPayload(
      "701235",
      "EPL",
      {
        boxscore: {
          teams: [
            { statistics: [{ name: "totalShots", label: "Shots", displayValue: "10" }] },
            { statistics: [{ name: "totalShots", label: "Shots", displayValue: "4" }] },
          ],
        },
      },
      "LIVE"
    );
    expect(fallbackParsed.statistics[0]).toMatchObject({ homeValue: "10", awayValue: "4" });
  });

  test("Stats pages share unified AppShell, streamlined history tabs, and dual-theme toggle", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });

    // Skip labels ("ไม่น่าเล่น") must never render on match rows
    await expect(page.getByText("ไม่น่าเล่น")).toHaveCount(0);

    // Click สถิติระบบ in unified topbar
    await page.getByRole("link", { name: /สถิติระบบ|Stats/i }).first().click();
    await page.waitForURL("**/performance");

    // Unified AppShell 3-tab nav remains present with Stats active
    const statsMainTab = page.locator('nav[aria-label="Main"] a[href="/performance"]');
    await expect(statsMainTab).toHaveAttribute("aria-current", "page");

    // Only Performance & Backtests appear in sub-tabs (Lab/Data/Settings removed from nav)
    const subNav = page.locator('nav[aria-label="Research Sections"]');
    await expect(subNav).toBeVisible();
    await expect(subNav.locator('a[href="/performance"]')).toBeVisible();
    await expect(subNav.locator('a[href="/backtests"]')).toBeVisible();
    await expect(subNav.locator('a[href="/lab"]')).toHaveCount(0);

    // Dark <-> Light theme toggle works seamlessly on /performance
    await page.waitForLoadState("networkidle");
    const html = page.locator("html");
    const initialTheme = await html.getAttribute("data-theme");
    await page.getByRole("button", { name: /Switch to (light|dark) mode|สลับเป็นโหมด/i }).click();
    const toggledTheme = await html.getAttribute("data-theme");
    expect(toggledTheme).not.toBe(initialTheme);
  });
});
