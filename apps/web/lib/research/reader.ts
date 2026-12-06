import fs from "node:fs";
import path from "node:path";
import type {
  ActiveReleasePointer,
  DataSourcesPayload,
  DateIndexEntry,
  ExperimentRunSummary,
  FixtureDetailPayload,
  FixtureSummaryCard,
  PerformanceSummaryPayload,
  ResearchEnvelope,
  ResearchMeta,
  TeamDetailPayload,
  TodayPayload,
} from "./contracts";

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function isValidResearchId(value: string): boolean {
  return ID_REGEX.test(value);
}

function resolveReleasesRoot(): string {
  if (process.env.MEBALL_RELEASES_ROOT) {
    return process.env.MEBALL_RELEASES_ROOT;
  }
  const candidates = [
    path.resolve(process.cwd(), "..", "..", "data", "releases"),
    path.resolve(process.cwd(), "data", "releases"),
    path.resolve(process.cwd(), "apps", "web", "data", "releases"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "active.json"))) {
      return candidate;
    }
  }
  return candidates[1];
}

function emptyMeta(): ResearchMeta {
  return {
    release_id: null,
    schema_version: null,
    dataset_version: null,
    season_policy_lock: "2025/26_DENIED",
  };
}

export interface PinnedRelease {
  pointer: ActiveReleasePointer;
  releaseDir: string;
  meta: ResearchMeta;
}

export function pinActiveRelease(): PinnedRelease | null {
  const root = resolveReleasesRoot();
  const activePath = path.join(root, "active.json");
  if (!fs.existsSync(activePath)) {
    return null;
  }
  try {
    const pointer = JSON.parse(fs.readFileSync(activePath, "utf-8")) as ActiveReleasePointer;
    if (!pointer.release_id || !isValidResearchId(pointer.release_id)) {
      return null;
    }
    const releaseDir = path.join(root, pointer.release_id);
    if (!fs.existsSync(releaseDir) || !fs.existsSync(path.join(releaseDir, "manifest.json"))) {
      return null;
    }
    return {
      pointer,
      releaseDir,
      meta: {
        release_id: pointer.release_id,
        schema_version: pointer.schema_version,
        dataset_version: pointer.dataset_version,
        season_policy_lock: "2025/26_DENIED",
        updated_at: pointer.updated_at,
      },
    };
  } catch {
    return null;
  }
}

function readReleaseJson<T>(releaseDir: string, relPath: string): T | null {
  const fullPath = path.join(releaseDir, relPath);
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(fullPath, "utf-8")) as T;
  } catch {
    return null;
  }
}

export function readTodayFromRelease(
  dateParam?: string | null
): { status: number; body: ResearchEnvelope<TodayPayload> } {
  const pinned = pinActiveRelease();
  if (!pinned) {
    return {
      status: 503,
      body: {
        data: null,
        meta: emptyMeta(),
        error: { code: "RELEASE_UNAVAILABLE", message: "No active local research release found." },
      },
    };
  }

  const indexData = readReleaseJson<{ dates: DateIndexEntry[] }>(pinned.releaseDir, "dates/index.json");
  const availableDates = indexData?.dates ?? [];
  if (availableDates.length === 0) {
    return {
      status: 200,
      body: {
        data: { selected_date: null, available_dates: [], fixtures: [] },
        meta: pinned.meta,
        error: null,
      },
    };
  }

  const targetDate = dateParam && isValidResearchId(dateParam) ? dateParam : availableDates[0].date_bangkok;
  if (dateParam && !isValidResearchId(dateParam)) {
    return {
      status: 422,
      body: {
        data: null,
        meta: pinned.meta,
        error: { code: "INVALID_ID", message: "Invalid date parameter format." },
      },
    };
  }

  const datePayload = readReleaseJson<{ date_bangkok: string; fixtures: FixtureSummaryCard[] }>(
    pinned.releaseDir,
    `dates/${targetDate}.json`
  );
  if (!datePayload) {
    return {
      status: 404,
      body: {
        data: null,
        meta: pinned.meta,
        error: { code: "NOT_FOUND", message: `No fixtures published for date ${targetDate}.` },
      },
    };
  }

  return {
    status: 200,
    body: {
      data: {
        selected_date: targetDate,
        available_dates: availableDates,
        fixtures: datePayload.fixtures,
      },
      meta: pinned.meta,
      error: null,
    },
  };
}

export function readFixtureFromRelease(
  fixtureId: string
): { status: number; body: ResearchEnvelope<FixtureDetailPayload> } {
  const pinned = pinActiveRelease();
  if (!pinned) {
    return {
      status: 503,
      body: {
        data: null,
        meta: emptyMeta(),
        error: { code: "RELEASE_UNAVAILABLE", message: "No active local research release found." },
      },
    };
  }
  if (!isValidResearchId(fixtureId)) {
    return {
      status: 422,
      body: {
        data: null,
        meta: pinned.meta,
        error: { code: "INVALID_ID", message: "Invalid fixture ID." },
      },
    };
  }
  const detail = readReleaseJson<FixtureDetailPayload>(pinned.releaseDir, `fixtures/${fixtureId}.json`);
  if (!detail) {
    return {
      status: 404,
      body: {
        data: null,
        meta: pinned.meta,
        error: { code: "NOT_FOUND", message: `Fixture ${fixtureId} not found in active release.` },
      },
    };
  }
  return { status: 200, body: { data: detail, meta: pinned.meta, error: null } };
}

export function readTeamFromRelease(
  teamId: string
): { status: number; body: ResearchEnvelope<TeamDetailPayload> } {
  const pinned = pinActiveRelease();
  if (!pinned) {
    return {
      status: 503,
      body: {
        data: null,
        meta: emptyMeta(),
        error: { code: "RELEASE_UNAVAILABLE", message: "No active local research release found." },
      },
    };
  }
  if (!isValidResearchId(teamId)) {
    return {
      status: 422,
      body: {
        data: null,
        meta: pinned.meta,
        error: { code: "INVALID_ID", message: "Invalid team ID." },
      },
    };
  }
  const detail = readReleaseJson<TeamDetailPayload>(pinned.releaseDir, `teams/${teamId}.json`);
  if (!detail) {
    return {
      status: 404,
      body: {
        data: null,
        meta: pinned.meta,
        error: { code: "NOT_FOUND", message: `Team ${teamId} not found in active release.` },
      },
    };
  }
  return { status: 200, body: { data: detail, meta: pinned.meta, error: null } };
}

export function readExperimentsFromRelease(): {
  status: number;
  body: ResearchEnvelope<{ experiments: ExperimentRunSummary[] }>;
} {
  const pinned = pinActiveRelease();
  if (!pinned) {
    return {
      status: 503,
      body: {
        data: null,
        meta: emptyMeta(),
        error: { code: "RELEASE_UNAVAILABLE", message: "No active local research release found." },
      },
    };
  }
  const idx = readReleaseJson<{ experiments: Array<{ experiment_id: string }> }>(
    pinned.releaseDir,
    "experiments/index.json"
  );
  const runs: ExperimentRunSummary[] = [];
  for (const item of idx?.experiments ?? []) {
    if (isValidResearchId(item.experiment_id)) {
      const run = readReleaseJson<ExperimentRunSummary>(
        pinned.releaseDir,
        `experiments/${item.experiment_id}.json`
      );
      if (run) {
        runs.push(run);
      }
    }
  }
  return { status: 200, body: { data: { experiments: runs }, meta: pinned.meta, error: null } };
}

export function readPerformanceFromRelease(): {
  status: number;
  body: ResearchEnvelope<PerformanceSummaryPayload>;
} {
  const pinned = pinActiveRelease();
  if (!pinned) {
    return {
      status: 503,
      body: {
        data: null,
        meta: emptyMeta(),
        error: { code: "RELEASE_UNAVAILABLE", message: "No active local research release found." },
      },
    };
  }
  const perf = readReleaseJson<PerformanceSummaryPayload>(pinned.releaseDir, "performance/summary.json");
  if (!perf) {
    return {
      status: 404,
      body: {
        data: null,
        meta: pinned.meta,
        error: { code: "NOT_FOUND", message: "Performance summary not found in release." },
      },
    };
  }
  return { status: 200, body: { data: perf, meta: pinned.meta, error: null } };
}

export function readDataSourcesFromRelease(): {
  status: number;
  body: ResearchEnvelope<DataSourcesPayload>;
} {
  const pinned = pinActiveRelease();
  if (!pinned) {
    return {
      status: 503,
      body: {
        data: null,
        meta: emptyMeta(),
        error: { code: "RELEASE_UNAVAILABLE", message: "No active local research release found." },
      },
    };
  }
  const sources = readReleaseJson<DataSourcesPayload>(pinned.releaseDir, "data/sources.json");
  if (!sources) {
    return {
      status: 404,
      body: {
        data: null,
        meta: pinned.meta,
        error: { code: "NOT_FOUND", message: "Data sources not found in release." },
      },
    };
  }
  return { status: 200, body: { data: sources, meta: pinned.meta, error: null } };
}
