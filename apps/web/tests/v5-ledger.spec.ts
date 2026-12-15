import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";
import { GET as runCron } from "../app/api/cron/sync-ledger/route";
import { summarizeLedgerEntries, type PaperLedgerEntry } from "../lib/live/ledger";
import { getBangkokDateString } from "../lib/live/schedule";
import { fetchSupabaseLedgerEntries, upsertSupabaseLedgerEntries } from "../lib/live/supabaseStore";

function withEnv(values: Record<string, string>) {
  const saved = { ...process.env };
  Object.assign(process.env, values);
  return () => {
    for (const key of Object.keys(values)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  };
}

test("cron captures tomorrow's Bangkok fixtures and builds one combined handicap slate", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meball-v5-cron-"));
  const restoreEnv = withEnv({
    MEBALL_LEDGER_PATH: path.join(dir, "ledger.jsonl"),
    MEBALL_STEP_LEDGER_PATH: path.join(dir, "steps.jsonl"),
    MEBALL_LIVE_CACHE_DIR: path.join(dir, "cache"),
    CRON_SECRET: "",
    VERCEL: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    API_FOOTBALL_KEY: "",
    FOOTBALL_DATA_ORG_API_KEY: "",
    THE_ODDS_API_KEY: "",
  });
  const originalFetch = globalThis.fetch;
  const tomorrow = getBangkokDateString(1);
  const today = getBangkokDateString();
  const events = [
    ["Man City", "Everton"], ["Arsenal", "Southampton"], ["Liverpool", "Leicester"],
    ["Chelsea", "Ipswich"], ["Newcastle", "Wolves"],
  ].map(([home, away], i) => ({
    id: `v5-${i}`,
    date: new Date(`${tomorrow}T03:00:00+07:00`).toISOString(),
    status: { type: { state: "pre" } },
    competitions: [{
      competitors: [
        { homeAway: "home", team: { displayName: home } },
        { homeAway: "away", team: { displayName: away } },
      ],
      odds: [{
        moneyline: {
          home: { open: { odds: "-330" } },
          draw: { open: { odds: "+500" } },
          away: { open: { odds: "+850" } },
        },
        pointSpread: {
          home: { open: { line: "0.5", odds: "-110" } },
          away: { open: { line: "-0.5", odds: "-110" } },
        },
      }],
    }],
  }));
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    const isPremierLeague = url.pathname.endsWith("/eng.1/scoreboard");
    return Response.json({ events: isPremierLeague && url.searchParams.get("dates") === today.replaceAll("-", "") ? events : [] });
  };
  try {
    const request = new NextRequest("http://localhost/api/cron/sync-ledger");
    const response = await runCron(request);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.capture.captured).toBeGreaterThan(0);
    expect(body.summary.recentEntries[0].dateBkk).toBe(tomorrow);
    expect(body.stepCapture.captured).toBeGreaterThan(0);
    expect(fs.readFileSync(path.join(dir, "steps.jsonl"), "utf8")).toContain("v5-");
    const rerun = await (await runCron(request)).json();
    expect(rerun.capture).toEqual({ captured: 0, skippedExisting: body.capture.captured });
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Supabase reads the newest 2000 across capped pages and round-trips CLV", async () => {
  const restoreEnv = withEnv({ SUPABASE_URL: "http://supabase.test", SUPABASE_SERVICE_ROLE_KEY: "test-key" });
  const originalFetch = globalThis.fetch;
  const queries: URL[] = [];
  const row = {
    status: "SETTLED", verdict_1x2: { capturedOdds: 2.1 }, verdict_handicap: { capturedOdds: 1.9 },
    closing_odds_1x2: 2, closing_odds_hdp: 2, clv_1x2_pct: 5, clv_hdp_pct: -5,
    flat_pnl_hdp: 0.45, steam_1x2_pct: 2.4, steam_hdp_pct: -2.5,
  };
  const posts: Array<Array<Record<string, unknown>>> = [];
  let schema = 6;
  globalThis.fetch = async (input, init) => {
    if (init?.method === "POST") {
      const rows = JSON.parse(String(init.body));
      posts.push(rows);
      if (schema === 4 && "closing_odds_1x2" in rows[0]) {
        return Response.json({ code: "PGRST204", message: "Missing closing_odds_1x2 column" }, { status: 400 });
      }
      if (schema === 5 && "flat_pnl_hdp" in rows[0]) {
        return Response.json({ code: "PGRST204", message: "Missing flat_pnl_hdp column" }, { status: 400 });
      }
      return new Response(null, { status: 201 });
    }
    const url = new URL(String(input));
    queries.push(url);
    const offset = Number(url.searchParams.get("offset"));
    return Response.json(Array.from({ length: 1000 }, (_, i) => ({
      ...row, match_id: String(2100 - offset - i),
    })), { headers: { "Content-Range": `${offset}-${offset + 999}/2100` } });
  };
  try {
    const entries = await fetchSupabaseLedgerEntries();
    expect(queries[0].searchParams.get("order")).toMatch(/^captured_at\.desc/);
    expect(queries.map((url) => url.searchParams.get("limit"))).toEqual(["2000", "1000"]);
    expect(queries[1].searchParams.get("offset")).toBe("1000");
    expect(entries).toHaveLength(2000);
    expect(entries?.[0].matchId).toBe("101");
    expect(entries?.at(-1)).toMatchObject({ matchId: "2100", closingOdds1x2: 2, closingOddsHdp: 2, clv1x2Pct: 5, clvHdpPct: -5 });
    expect(await upsertSupabaseLedgerEntries(entries!.slice(-1))).toBe(true);
    expect(posts[0]).toEqual([expect.objectContaining(row)]);
    schema = 4;
    expect(await upsertSupabaseLedgerEntries(entries!.slice(-1))).toBe(true);
    expect(posts).toHaveLength(3);
    expect(posts[2][0]).not.toHaveProperty("closing_odds_1x2");
    expect(posts[2][0]).toHaveProperty("match_id", "2100");
    schema = 5;
    expect(await upsertSupabaseLedgerEntries(entries!.slice(-1))).toBe(true);
    expect(posts[4][0]).not.toHaveProperty("flat_pnl_hdp");
    expect(posts[4][0]).toHaveProperty("clv_hdp_pct", -5);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test("picks analytics shares ledger fetches and renders empty, error, stale and preliminary states", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("meball-lang", "en");
    localStorage.setItem("meball-theme", "light");
  });
  const entry = {
    status: "SETTLED", dateBkk: "2026-12-10", settledAt: "2026-12-10T12:00:00Z",
    homeName: "Arsenal", awayName: "Chelsea", verdict1x2: {}, verdictHandicap: {},
  } as PaperLedgerEntry;
  const summary = summarizeLedgerEntries([
    { ...entry, matchId: "a", leagueCode: "EPL", dateBkk: "2026-12-11", flatPnl1x2: 1.5, grade1x2: "WIN", clv1x2Pct: 6, flatPnlHdp: 0.45, clvHdpPct: 3 },
    { ...entry, matchId: "b", leagueCode: "EPL", flatPnl1x2: -1, grade1x2: "LOSS" },
    { ...entry, matchId: "c", leagueCode: "E1", dateBkk: "2026-12-11", flatPnl1x2: 0.25, grade1x2: "WIN", clv1x2Pct: -2 },
  ], "test-ledger");
  expect(summary.equityCurve).toEqual([
    { dateBkk: "2026-12-10", cumulativePnl: -1, settledCount: 1 },
    { dateBkk: "2026-12-11", cumulativePnl: 0.75, settledCount: 2 },
  ]);
  let requests = 0;
  let allowResponse!: () => void;
  const waitForLoading = new Promise<void>((resolve) => { allowResponse = resolve; });
  await page.route("**/api/v1/live/ledger", async (route) => {
    requests += 1;
    if (requests === 1) {
      await waitForLoading;
      await route.fulfill({ status: 503 });
    } else {
      await route.fulfill({ json: requests === 2 ? summary : summarizeLedgerEntries([], "test-ledger") });
    }
  });
  await page.goto("/picks");
  const card = page.getByTestId("ledger-analytics-card");
  await expect(card.locator('[aria-busy="true"]')).toBeVisible();
  allowResponse();
  await expect(card.getByRole("alert")).toContainText("Unable to load");
  await card.getByRole("button", { name: "Retry analytics" }).click();
  await expect(card.getByRole("img")).toBeVisible();
  await expect(card.getByText("Stale data")).toBeVisible();
  await expect(card.getByText("Preliminary sample (3/5 settled)")).toBeVisible();
  await expect(card.getByText("Avg 1X2 CLV +2.00%")).toBeVisible();
  await expect(card.locator("tbody tr").first()).toContainText("EPL");
  await expect(card.locator("tbody tr").first()).toContainText("+25.00%");
  await expect(card.getByText("+0.75u").first()).toBeVisible();
  const handicap = card.getByRole("button", { name: "Handicap" });
  await handicap.click();
  await expect(handicap).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByRole("img", { name: /Handicap profit and loss/ })).toBeVisible();
  await expect(card.getByText("Avg Handicap CLV")).toBeVisible();
  await expect(card.getByText("+0.45u").first()).toBeVisible();
  await expect(card.getByText("Preliminary sample (1/5 settled)")).toBeVisible();
  await expect(card.locator("tbody tr").first()).toContainText("+45.00%");
  await expect(card.locator("tbody tr")).toHaveCount(1);
  const hitTarget = await handicap.boundingBox();
  expect(hitTarget?.width).toBeGreaterThanOrEqual(44);
  expect(hitTarget?.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await card.getByRole("button", { name: "1X2" }).click();
  await expect(card.getByRole("img", { name: /1X2 profit and loss/ })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(card.getByRole("table")).toBeVisible();
  await card.getByRole("button", { name: "Refresh analytics" }).click();
  await expect(card.getByText("No settled picks yet.")).toBeVisible();
  expect(requests).toBe(3);
});
