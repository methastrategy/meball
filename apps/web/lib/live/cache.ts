import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LiveScheduleResponse } from "./schedule";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const memoryCache = new Map<string, LiveScheduleResponse>();

function resolveCacheDir(): string {
  const configured = process.env.MEBALL_LIVE_CACHE_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
  }
  if (process.env.VERCEL === "1") {
    return path.join(os.tmpdir(), "meball", "live-cache");
  }
  return path.resolve(process.cwd(), ".cache", "live");
}

function getCacheFilePath(dateBkk: string): string | null {
  if (!DATE_REGEX.test(dateBkk)) return null;
  return path.join(resolveCacheDir(), `schedule-v2-${dateBkk}.json`);
}

export function isEligibleSettledSchedule(
  dateBkk: string,
  todayBkk: string,
  payload: LiveScheduleResponse
): boolean {
  return (
    DATE_REGEX.test(dateBkk) &&
    dateBkk < todayBkk &&
    payload.matches.length > 0 &&
    payload.counts.live === 0 &&
    payload.counts.upcoming === 0
  );
}

export function readSettledScheduleCache(dateBkk: string): LiveScheduleResponse | null {
  if (!DATE_REGEX.test(dateBkk)) return null;

  const memHit = memoryCache.get(dateBkk);
  if (memHit) return memHit;

  const filePath = getCacheFilePath(dateBkk);
  if (!filePath) return null;

  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw) as LiveScheduleResponse;
    if (!parsed || !Array.isArray(parsed.matches) || parsed.date !== dateBkk) {
      return null;
    }
    memoryCache.set(dateBkk, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeSettledScheduleCache(
  dateBkk: string,
  payload: LiveScheduleResponse
): void {
  if (!DATE_REGEX.test(dateBkk)) return;
  memoryCache.set(dateBkk, payload);

  const filePath = getCacheFilePath(dateBkk);
  if (!filePath) return;

  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload), "utf-8");
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Degrade silently to in-memory cache on read-only environments
  }
}
