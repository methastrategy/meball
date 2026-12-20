import type { PaperLedgerEntry } from "./ledger";

export interface StepLedgerRecord {
  stepKey: string;
  dateBkk: string;
  tier: 2 | 3 | 4 | 5;
  status: "READY" | "ABSTAIN";
  combinedMultiplier: number | null;
  jointSurvivalProbPct: number | null;
  legs: unknown[];
  ticketStatus: "PENDING" | "SETTLED" | "ABSTAIN";
  settledAt: string | null;
  ticketPnl: number | null;
  createdAt?: string;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

function buildHeaders(key: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

interface SupabasePaperLedgerRow {
  match_id: string;
  date_bkk: string;
  league_code: string;
  home_name: string;
  away_name: string;
  kickoff_utc: string;
  captured_at: string;
  data_source: PaperLedgerEntry["dataSource"];
  verdict_1x2: PaperLedgerEntry["verdict1x2"];
  verdict_handicap: PaperLedgerEntry["verdictHandicap"];
  probs_1x2: PaperLedgerEntry["probs1x2"];
  market_devig_1x2: PaperLedgerEntry["marketDevig1x2"];
  value_edge: PaperLedgerEntry["valueEdge"];
  status: PaperLedgerEntry["status"];
  settled_at: string | null;
  final_home_score: number | null;
  final_away_score: number | null;
  grade_1x2: PaperLedgerEntry["grade1x2"];
  grade_handicap: PaperLedgerEntry["gradeHandicap"];
  flat_pnl_1x2: number | null;
  positive_ev_pnl: number | null;
  brier_1x2: number | null;
  log_loss_1x2: number | null;
  closing_odds_1x2?: number | null;
  closing_odds_hdp?: number | null;
  clv_1x2_pct?: number | null;
  clv_hdp_pct?: number | null;
  flat_pnl_hdp?: number | null;
  steam_1x2_pct?: number | null;
  steam_hdp_pct?: number | null;
  closing_1x2_observed_at?: string | null;
  closing_hdp_observed_at?: string | null;
}

function toPaperRow(e: PaperLedgerEntry): SupabasePaperLedgerRow {
  return {
    match_id: e.matchId,
    date_bkk: e.dateBkk,
    league_code: e.leagueCode,
    home_name: e.homeName,
    away_name: e.awayName,
    kickoff_utc: e.kickoffUtc,
    captured_at: e.capturedAt,
    data_source: e.dataSource,
    verdict_1x2: e.verdict1x2,
    verdict_handicap: e.verdictHandicap,
    probs_1x2: e.probs1x2,
    market_devig_1x2: e.marketDevig1x2,
    value_edge: e.valueEdge,
    status: e.status,
    settled_at: e.settledAt,
    final_home_score: e.finalHomeScore,
    final_away_score: e.finalAwayScore,
    grade_1x2: e.grade1x2,
    grade_handicap: e.gradeHandicap,
    flat_pnl_1x2: e.flatPnl1x2,
    positive_ev_pnl: e.positiveEvPnl ?? null,
    brier_1x2: e.brier1x2,
    log_loss_1x2: e.logLoss1x2,
    closing_odds_1x2: e.closingOdds1x2 ?? null,
    closing_odds_hdp: e.closingOddsHdp ?? null,
    clv_1x2_pct: e.clv1x2Pct ?? null,
    clv_hdp_pct: e.clvHdpPct ?? null,
    flat_pnl_hdp: e.flatPnlHdp ?? null,
    steam_1x2_pct: e.steam1x2Pct ?? null,
    steam_hdp_pct: e.steamHdpPct ?? null,
    closing_1x2_observed_at: e.closing1x2ObservedAt ?? null,
    closing_hdp_observed_at: e.closingHdpObservedAt ?? null,
  };
}

function fromPaperRow(r: SupabasePaperLedgerRow): PaperLedgerEntry {
  return {
    matchId: r.match_id,
    dateBkk: r.date_bkk,
    leagueCode: r.league_code,
    homeName: r.home_name,
    awayName: r.away_name,
    kickoffUtc: r.kickoff_utc,
    capturedAt: r.captured_at,
    dataSource: r.data_source,
    verdict1x2: r.verdict_1x2,
    verdictHandicap: r.verdict_handicap,
    probs1x2: r.probs_1x2,
    marketDevig1x2: r.market_devig_1x2,
    valueEdge: r.value_edge,
    status: r.status,
    settledAt: r.settled_at,
    finalHomeScore: r.final_home_score,
    finalAwayScore: r.final_away_score,
    grade1x2: r.grade_1x2,
    gradeHandicap: r.grade_handicap,
    flatPnl1x2: r.flat_pnl_1x2,
    positiveEvPnl: r.positive_ev_pnl,
    brier1x2: r.brier_1x2,
    logLoss1x2: r.log_loss_1x2,
    closingOdds1x2: r.closing_odds_1x2,
    closingOddsHdp: r.closing_odds_hdp,
    clv1x2Pct: r.clv_1x2_pct,
    clvHdpPct: r.clv_hdp_pct,
    flatPnlHdp: r.flat_pnl_hdp,
    steam1x2Pct: r.steam_1x2_pct,
    steamHdpPct: r.steam_hdp_pct,
    closing1x2ObservedAt: r.closing_1x2_observed_at ? new Date(r.closing_1x2_observed_at).toISOString() : undefined,
    closingHdpObservedAt: r.closing_hdp_observed_at ? new Date(r.closing_hdp_observed_at).toISOString() : undefined,
  };
}

export async function fetchSupabaseLedgerEntries(): Promise<PaperLedgerEntry[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const rows: SupabasePaperLedgerRow[] = [];
    const limit = 2000;
    while (rows.length < limit) {
      const offset = rows.length;
      const query = `select=*&order=captured_at.desc,match_id.desc&limit=${limit - offset}`;
      const res = await fetch(
        `${cfg.url}/rest/v1/paper_ledger?${query}${offset ? `&offset=${offset}` : ""}`,
        {
          headers: buildHeaders(cfg.key, { Prefer: "count=exact" }),
          cache: "no-store",
          signal: controller.signal,
        }
      );
      if (!res.ok) return null;
      const page = (await res.json()) as SupabasePaperLedgerRow[];
      if (!Array.isArray(page)) return null;
      rows.push(...page);
      const total = Number(res.headers.get("Content-Range")?.split("/")[1]);
      if (page.length === 0 || !Number.isFinite(total) || rows.length >= total) break;
    }
    return rows.map(fromPaperRow).reverse();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const v5Fields = /\b(?:closing_odds_1x2|closing_odds_hdp|clv_1x2_pct|clv_hdp_pct)\b/;
const v6Fields = /\b(?:flat_pnl_hdp|steam_1x2_pct|steam_hdp_pct|closing_1x2_observed_at|closing_hdp_observed_at)\b/;

async function writePaperLedger(
  write: (schema: number, signal: AbortSignal) => Promise<Response>,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    let schema = 6;
    while (schema >= 4) {
      const res = await write(schema, controller.signal);
      if (res.ok) return true;
      if (res.status !== 400) return false;
      const error = await res.json() as { code?: string; message?: string };
      if (error.code !== "PGRST204") return false;
      if (schema > 5 && v6Fields.test(error.message ?? "")) schema = 5;
      else if (schema > 4 && v5Fields.test(error.message ?? "")) schema = 4;
      else return false;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function upsertSupabaseLedgerEntries(
  entries: PaperLedgerEntry[],
  insertOnly = false,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg || entries.length === 0) return false;
  const rows = entries.map(toPaperRow);
  return writePaperLedger((schema, signal) => fetch(cfg.url + "/rest/v1/paper_ledger?on_conflict=match_id", {
    method: "POST",
    headers: buildHeaders(cfg.key, {
      Prefer: "resolution=" + (insertOnly ? "ignore" : "merge") + "-duplicates,return=minimal",
    }),
    body: JSON.stringify(rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) =>
      (schema >= 5 || !v5Fields.test(key)) && (schema >= 6 || !v6Fields.test(key))
    )))),
    signal,
  }));
}

export async function updateSupabaseClosingOdds(
  entry: PaperLedgerEntry, oneXTwo: boolean, handicap: boolean, officialClose = false,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;

  const patch = async (
    market: "1x2" | "hdp", quote: number, clv: number | null | undefined,
    steam: number | null | undefined, observedAt?: string,
  ) => {
    const now = new Date().toISOString();
    if (!officialClose && (!observedAt || Date.parse(now) >= Date.parse(entry.kickoffUtc))) return false;
    const quoteField = "closing_odds_" + market;
    const timeField = "closing_" + market + "_observed_at";
    return writePaperLedger((schema, signal) => {
      if (schema < 5) return Promise.resolve(new Response(null, { status: 422 }));
      const query = new URLSearchParams({
        match_id: "eq." + entry.matchId,
        captured_at: "eq." + entry.capturedAt,
        status: "eq.PENDING",
      });
      const body: Record<string, unknown> = { [quoteField]: quote, ["clv_" + market + "_pct"]: clv ?? null };
      if (officialClose) {
        query.set(quoteField, "is.null");
      } else {
        query.set("kickoff_utc", "gt." + now);
        if (schema >= 6) {
          query.set("or", "(" + timeField + ".is.null," + timeField + ".lt." + observedAt + ")");
          body[timeField] = observedAt;
        }
      }
      if (schema >= 6) body["steam_" + market + "_pct"] = steam ?? null;
      return fetch(cfg.url + "/rest/v1/paper_ledger?" + query, {
        method: "PATCH", headers: buildHeaders(cfg.key), body: JSON.stringify(body), signal,
      });
    });
  };

  const updates = [];
  if (oneXTwo && entry.closingOdds1x2 != null) {
    updates.push(patch("1x2", entry.closingOdds1x2, entry.clv1x2Pct, entry.steam1x2Pct, entry.closing1x2ObservedAt));
  }
  if (handicap && entry.closingOddsHdp != null) {
    updates.push(patch("hdp", entry.closingOddsHdp, entry.clvHdpPct, entry.steamHdpPct, entry.closingHdpObservedAt));
  }
  return updates.length > 0 && (await Promise.all(updates)).every(Boolean);
}

export async function settleSupabaseLedgerEntries(entries: PaperLedgerEntry[]): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg || !entries.length) return false;
  // Recover captures made during an earlier database outage without overwriting remote picks.
  if (!await upsertSupabaseLedgerEntries(entries, true)) return false;
  const results = await Promise.all(entries.map(async (entry) => {
    await updateSupabaseClosingOdds(entry, !entry.closing1x2ObservedAt, !entry.closingHdpObservedAt, true);
    const query = new URLSearchParams({
      match_id: "eq." + entry.matchId, captured_at: "eq." + entry.capturedAt, status: "eq.PENDING",
    });
    const row = toPaperRow(entry);
    return writePaperLedger((schema, signal) => fetch(cfg.url + "/rest/v1/paper_ledger?" + query, {
      method: "PATCH",
      headers: buildHeaders(cfg.key),
      body: JSON.stringify({
        status: row.status,
        settled_at: row.settled_at,
        final_home_score: row.final_home_score,
        final_away_score: row.final_away_score,
        grade_1x2: row.grade_1x2,
        grade_handicap: row.grade_handicap,
        flat_pnl_1x2: row.flat_pnl_1x2,
        positive_ev_pnl: row.positive_ev_pnl,
        brier_1x2: row.brier_1x2,
        log_loss_1x2: row.log_loss_1x2,
        ...(schema >= 6 ? { flat_pnl_hdp: row.flat_pnl_hdp } : {}),
      }),
      signal,
    }));
  }));
  return results.every(Boolean);
}

export async function fetchSupabaseOddsCache(
  cacheKey: string
): Promise<{ payload: unknown; expiresAt: string } | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/odds_cache?cache_key=eq.${encodeURIComponent(cacheKey)}&select=payload,expires_at&limit=1`,
      {
        headers: buildHeaders(cfg.key),
        cache: "no-store",
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ payload: unknown; expires_at: string }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return { payload: rows[0].payload, expiresAt: rows[0].expires_at };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function upsertSupabaseOddsCache(
  cacheKey: string,
  leagueCode: string,
  payload: unknown,
  expiresAt: string
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${cfg.url}/rest/v1/odds_cache?on_conflict=cache_key`, {
      method: "POST",
      headers: buildHeaders(cfg.key, {
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify([
        {
          cache_key: cacheKey,
          league_code: leagueCode,
          payload,
          fetched_at: new Date().toISOString(),
          expires_at: expiresAt,
        },
      ]),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

interface SupabaseStepRow {
  step_key: string;
  date_bkk: string;
  tier: 2 | 3 | 4 | 5;
  status: "READY" | "ABSTAIN";
  combined_multiplier: number | null;
  joint_survival_prob_pct: number | null;
  legs: unknown[];
  ticket_status: "PENDING" | "SETTLED" | "ABSTAIN";
  settled_at: string | null;
  ticket_pnl: number | null;
  created_at?: string;
}

export async function fetchSupabaseStepTickets(): Promise<StepLedgerRecord[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/step_ledger?select=*&order=date_bkk.desc,tier.asc&limit=500`,
      {
        headers: buildHeaders(cfg.key),
        cache: "no-store",
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as SupabaseStepRow[];
    if (!Array.isArray(rows)) return null;
    return rows.map((r) => ({
      stepKey: r.step_key,
      dateBkk: r.date_bkk,
      tier: r.tier,
      status: r.status,
      combinedMultiplier: r.combined_multiplier,
      jointSurvivalProbPct: r.joint_survival_prob_pct,
      legs: Array.isArray(r.legs) ? r.legs : [],
      ticketStatus: r.ticket_status,
      settledAt: r.settled_at,
      ticketPnl: r.ticket_pnl,
      createdAt: r.created_at,
    }));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function upsertSupabaseStepTickets(
  records: StepLedgerRecord[]
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg || records.length === 0) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const postRows = async (subset: StepLedgerRecord[]) =>
    fetch(`${cfg.url}/rest/v1/step_ledger?on_conflict=step_key`, {
      method: "POST",
      headers: buildHeaders(cfg.key, {
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(
        subset.map((r) => ({
          step_key: r.stepKey,
          date_bkk: r.dateBkk,
          tier: r.tier,
          status: r.status,
          combined_multiplier: r.combinedMultiplier,
          joint_survival_prob_pct: r.jointSurvivalProbPct,
          legs: r.legs,
          ticket_status: r.ticketStatus,
          settled_at: r.settledAt,
          ticket_pnl: r.ticketPnl,
          updated_at: new Date().toISOString(),
        }))
      ),
      signal: controller.signal,
    });

  try {
    const res = await postRows(records);
    if (res.ok) return true;
    if (res.status === 400) {
      const legacy = records.filter((r) => r.tier !== 2);
      if (legacy.length > 0 && legacy.length < records.length) {
        const retry = await postRows(legacy);
        return retry.ok;
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
