import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ELO_DEFAULT_RATING = 1500.0;
export const ELO_HOME_ADVANTAGE = 65.0;
export const ELO_K_FACTOR = 24.0;

interface SettledMatchLite {
  id?: string;
  homeName?: string;
  homeShort?: string;
  awayName?: string;
  awayShort?: string;
  kickoffUtc?: string;
  dateBkk?: string;
  status?: string;
  homeScore?: number | null;
  awayScore?: number | null;
}

interface SettledScheduleFile {
  date?: string;
  updatedAt?: string;
  matches?: SettledMatchLite[];
}

export function normEloTeam(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bfc\b|\bcf\b|\bsc\b|\bac\b|\bas\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

export function calculateGoalDiffMultiplier(homeGoals: number, awayGoals: number): number {
  const diff = Math.abs(homeGoals - awayGoals);
  if (diff <= 1) return 1.0;
  if (diff === 2) return 1.5;
  return (11.0 + diff) / 8.0;
}

export function updateDynamicElo(
  homeRating: number,
  awayRating: number,
  homeGoals: number,
  awayGoals: number,
  homeAdvantage = ELO_HOME_ADVANTAGE,
  kFactor = ELO_K_FACTOR
): [number, number] {
  const diff = (awayRating - homeRating - homeAdvantage) / 400.0;
  const eHome = 1.0 / (1.0 + Math.pow(10.0, diff));
  const eAway = 1.0 - eHome;

  let sHome = 0.5;
  let sAway = 0.5;
  if (homeGoals > awayGoals) {
    sHome = 1.0;
    sAway = 0.0;
  } else if (homeGoals < awayGoals) {
    sHome = 0.0;
    sAway = 1.0;
  }

  const g = calculateGoalDiffMultiplier(homeGoals, awayGoals);
  const newHome = Math.round((homeRating + kFactor * g * (sHome - eHome)) * 100) / 100;
  const newAway = Math.round((awayRating + kFactor * g * (sAway - eAway)) * 100) / 100;
  return [newHome, newAway];
}

export function resolveRollingCacheDir(): string | null {
  const configured = process.env.MEBALL_LIVE_CACHE_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  const candidates = [
    process.env.VERCEL === "1" ? path.join(os.tmpdir(), "meball", "live-cache") : "",
    path.resolve(process.cwd(), ".cache", "live"),
    path.resolve(process.cwd(), "apps", "web", ".cache", "live"),
  ].filter(Boolean);

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) return dir;
    } catch {
      // Ignore unreadable path
    }
  }
  return null;
}

let cachedDirSignature: string | null = null;
let cachedRollingByCutoff = new Map<string, Map<string, number>>();

export function resetRollingEloCache(): void {
  cachedDirSignature = null;
  cachedRollingByCutoff = new Map<string, Map<string, number>>();
}

export function computeRollingEloOverlay(
  baseElos: Map<string, number>,
  cacheDir?: string | null,
  beforeUtc?: string | null,
  trainingCutoff?: string | null
): Map<string, number> {
  const ratings = new Map<string, number>(baseElos);
  const targetDir = cacheDir === undefined ? resolveRollingCacheDir() : cacheDir;
  if (!targetDir) return ratings;

  let files: string[] = [];
  try {
    if (!fs.existsSync(targetDir)) return ratings;
    files = fs
      .readdirSync(targetDir)
      .filter((f) => /^schedule-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort();
  } catch {
    return ratings;
  }

  if (files.length === 0) return ratings;

  const seenIds = new Set<string>();
  const settledMatches: Array<{
    key: string;
    kickoff: string;
    homeKey: string;
    awayKey: string;
    homeGoals: number;
    awayGoals: number;
  }> = [];

  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(targetDir, file), "utf-8");
      const parsed = JSON.parse(raw) as SettledScheduleFile;
      if (!Array.isArray(parsed.matches)) continue;
      if (trainingCutoff && beforeUtc) {
        const observed = Date.parse(parsed.updatedAt ?? "");
        if (!Number.isFinite(observed) || observed > Date.parse(beforeUtc)) continue;
      }

      for (const m of parsed.matches) {
        if (m.status !== "FINISHED") continue;
        if (
          typeof m.homeScore !== "number" ||
          !Number.isFinite(m.homeScore) ||
          typeof m.awayScore !== "number" ||
          !Number.isFinite(m.awayScore)
        ) {
          continue;
        }
        const homeKey = normEloTeam(m.homeName ?? m.homeShort ?? "");
        const awayKey = normEloTeam(m.awayName ?? m.awayShort ?? "");
        if (!homeKey || !awayKey || homeKey === awayKey) continue;

        const dedupeKey = m.id
          ? String(m.id)
          : `${m.dateBkk ?? file}::${homeKey}::${awayKey}`;
        if (seenIds.has(dedupeKey)) continue;
        seenIds.add(dedupeKey);

        const kickoff = m.kickoffUtc || `${m.dateBkk ?? "1970-01-01"}T00:00:00Z`;
        if (trainingCutoff && Date.parse(kickoff) <= Date.parse(trainingCutoff)) continue;
        if (beforeUtc && Date.parse(kickoff) >= Date.parse(beforeUtc)) continue;

        settledMatches.push({
          key: dedupeKey,
          kickoff,
          homeKey,
          awayKey,
          homeGoals: m.homeScore,
          awayGoals: m.awayScore,
        });
      }
    } catch {
      // Skip corrupted or unreadable cache files
    }
  }

  settledMatches.sort((a, b) => a.kickoff.localeCompare(b.kickoff));

  for (const sm of settledMatches) {
    const hPrev = ratings.get(sm.homeKey) ?? ELO_DEFAULT_RATING;
    const aPrev = ratings.get(sm.awayKey) ?? ELO_DEFAULT_RATING;
    const [hNext, aNext] = updateDynamicElo(hPrev, aPrev, sm.homeGoals, sm.awayGoals);
    ratings.set(sm.homeKey, hNext);
    ratings.set(sm.awayKey, aNext);
  }

  return ratings;
}

export function getCachedRollingElos(
  baseElos: Map<string, number>,
  beforeUtc?: string | null,
  trainingCutoff?: string | null
): Map<string, number> {
  const dir = resolveRollingCacheDir();
  if (!dir) return baseElos;

  let sig = `${dir}|0|0|${baseElos.size}`;
  try {
    const files = fs
      .readdirSync(dir)
      .filter((f) => /^schedule-\d{4}-\d{2}-\d{2}\.json$/.test(f));
    let maxMtime = 0;
    for (const f of files) {
      try {
        const st = fs.statSync(path.join(dir, f));
        if (st.mtimeMs > maxMtime) maxMtime = st.mtimeMs;
      } catch {
        // Ignore transient stat error
      }
    }
    sig = `${dir}|${files.length}|${Math.floor(maxMtime)}|${baseElos.size}`;
  } catch {
    return baseElos;
  }

  if (cachedDirSignature !== sig) {
    cachedDirSignature = sig;
    cachedRollingByCutoff = new Map<string, Map<string, number>>();
  }

  const cutoffKey = `${trainingCutoff ?? ""}|${beforeUtc ?? ""}`;
  const hit = cachedRollingByCutoff.get(cutoffKey);
  if (hit) {
    return hit;
  }

  const next = computeRollingEloOverlay(baseElos, dir, beforeUtc, trainingCutoff);
  if (cachedRollingByCutoff.size >= 64) {
    cachedRollingByCutoff.clear();
  }
  cachedRollingByCutoff.set(cutoffKey, next);
  return next;
}
