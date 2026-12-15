import type { PaperLedgerEntry } from "./ledger";

export interface StepLedgerRecord {
  stepKey: string;
  dateBkk: string;
  tier: 3 | 4 | 5;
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
}

function toPaperRow(e: PaperLedgerEntry, includeClv: boolean): SupabasePaperLedgerRow {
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
    ...(includeClv ? {
      closing_odds_1x2: e.closingOdds1x2 ?? null,
      closing_odds_hdp: e.closingOddsHdp ?? null,
      clv_1x2_pct: e.clv1x2Pct ?? null,
      clv_hdp_pct: e.clvHdpPct ?? null,
    } : {}),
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

export async function upsertSupabaseLedgerEntries(
  entries: PaperLedgerEntry[]
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg || entries.length === 0) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const write = (includeClv: boolean) => fetch(`${cfg.url}/rest/v1/paper_ledger?on_conflict=match_id`, {
      method: "POST",
      headers: buildHeaders(cfg.key, {
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(entries.map((entry) => toPaperRow(entry, includeClv))),
      signal: controller.signal,
    });
    const res = await write(true);
    if (res.ok) return true;
    if (res.status !== 400) return false;
    const error = await res.json() as { code?: string; message?: string };
    const missingClv = error.code === "PGRST204" &&
      /\b(?:closing_odds_1x2|closing_odds_hdp|clv_1x2_pct|clv_hdp_pct)\b/.test(error.message ?? "");
    return missingClv && (await write(false)).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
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
  tier: 3 | 4 | 5;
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
  try {
    const res = await fetch(`${cfg.url}/rest/v1/step_ledger?on_conflict=step_key`, {
      method: "POST",
      headers: buildHeaders(cfg.key, {
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(
        records.map((r) => ({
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
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
