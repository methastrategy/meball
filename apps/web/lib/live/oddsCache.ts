import type { OddsEnrichment } from "./providers";
import { fetchSupabaseOddsCache, isSupabaseConfigured, upsertSupabaseOddsCache } from "./supabaseStore";

export const ODDS_CACHE_TTL_MS = 5 * 60 * 60 * 1000; // 5 hours

interface MemoryOddsEntry {
  expiresAtMs: number;
  entries: Array<[string, OddsEnrichment]>;
}

const memoryOddsCache = new Map<string, MemoryOddsEntry>();

export function clearMemoryOddsCache(): void {
  memoryOddsCache.clear();
}

export async function getOrFetchLeagueOddsWithCache(
  leagueCode: string,
  dateBkk: string,
  fetcher: () => Promise<Map<string, OddsEnrichment>>,
  nowMs: number = Date.now()
): Promise<Map<string, OddsEnrichment>> {
  const cacheKey = `odds:${dateBkk}:${leagueCode}`;

  const mem = memoryOddsCache.get(cacheKey);
  if (mem && mem.expiresAtMs > nowMs) {
    return new Map(mem.entries);
  }

  if (isSupabaseConfigured()) {
    const remote = await fetchSupabaseOddsCache(cacheKey);
    if (remote) {
      const expiresAtMs = Date.parse(remote.expiresAt);
      if (Number.isFinite(expiresAtMs) && expiresAtMs > nowMs && Array.isArray(remote.payload)) {
        const entries = remote.payload as Array<[string, OddsEnrichment]>;
        memoryOddsCache.set(cacheKey, { expiresAtMs, entries });
        return new Map(entries);
      }
    }
  }

  const freshMap = await fetcher();
  const entries = Array.from(freshMap.entries());
  const expiresAtMs = nowMs + ODDS_CACHE_TTL_MS;
  memoryOddsCache.set(cacheKey, { expiresAtMs, entries });

  if (isSupabaseConfigured()) {
    await upsertSupabaseOddsCache(
      cacheKey,
      leagueCode,
      entries,
      new Date(expiresAtMs).toISOString()
    );
  }

  return freshMap;
}
