# meBall 2.0 — Local-First Football Quant Research Platform Implementation Plan

- **สถานะ:** พร้อมขออนุมัติเพื่อเริ่มดำเนินการ (Slices 1–5)
- **ฐานระบบ (`main`):** `9ae9a6f` (`pytest`: `107/107` passing)
- **สาขางาน (`feature/meball-v2`):** `4427434` (มีโครง `WP-01`: 8 research routes placeholder, `playwright.config.ts`, `football_engine/__main__.py`)
- **เอกสารอ้างอิง (`wip/docs-and-outputs-20261206`):** `f27e6c8` (`outputs/implementation_plan.md`, `outputs/meball-architecture/BLUEPRINT.md`, `outputs/meball-architecture/plan.md`)

---

## 1. ข้อสรุปจากการสัมภาษณ์ (Locked Decisions)

1. **ทิศทางหลัก:** พัฒนา **`meBall 2.0` Local-First Research Platform** บน `feature/meball-v2` ครอบคลุม 8 หน้าวิจัย (`/today`, `/matches/[id]`, `/teams/[id]`, `/lab`, `/backtests`, `/performance`, `/data`, `/settings`), ใช้ `DuckDB` + `Parquet` เป็น research store, งบค่าบริการใหม่ `฿0`, โฟกัส 5 รายการ (`EPL`, `Serie A`, `Bundesliga`, `UCL`, `UEL`), และล็อกปฏิเสธฤดูกาล `2025/26` อย่างเด็ดขาด
2. **แหล่งข้อมูล (WP-02):** สร้างระบบ Admission + `Parquet`/`DuckDB` พร้อม **Deterministic Synthetic Historical Dataset** (ครอบคลุม `2023/24`–`2024/25` ทั้ง 5 รายการ พร้อมเคสทดสอบ: บล็อก `2025/26`, เลื่อนเตะ/schedule revision, แก้ผลย้อนหลัง/result revision, นัดชิงสนามกลาง, cold-start abstention, และ duplicate/ambiguous team ID quarantine) ควบคู่กับตัวนำเข้า CSV/Parquet มาตรฐานสำหรับข้อมูลจริงในอนาคต
3. **Coexistence & Cutover:** คงระบบ `v1.2` (`apps/api`, `football_engine/db`, `apps/worker`, และชุดทดสอบ `tests/` เดิม `107` ข้อ) ให้ผ่านตลอดทาง และคง `/` เป็นหน้าเดิมจนกว่าหน้า `(research)` ทั้ง 8 หน้าจะผ่านทุกเกณฑ์ตรวจรับ จึงค่อย redirect `/` → `/today` ใน Slice 5
4. **ทิศทาง UI (`/medesign`):** **Direction A — Quant Editorial Dark (Terminal Precision)**
   - พื้นหลัง `#0a0e17` / `#121826` / `#1a2236`, ขอบ `1px` `#243048`
   - ใช้สีสื่อความหมายเฉพาะ emerald / amber / rose (ปราศจาก gradient ม่วง/นีออน)
   - ตัวเลขความน่าจะเป็นและตาราง metrics ใช้ `tabular-nums`
   - ฟอนต์ `"Inter", "IBM Plex Sans Thai"` (ภาษาไทย: `letter-spacing: 0`, `line-height >= 1.75`, `font-size: 106%`)
   - Touch targets `>= 44×44px`, keyboard navigable, รองรับความกว้าง `390 / 768 / 1440px`
   - แสดงเวลาใน `Asia/Bangkok (UTC+7)` โดยเก็บข้อมูลเป็น ISO 8601 UTC
   - จัดการครบ 5 surface states (`Loading`, `Error`, `Empty`, `Stale`, `Abstain`)
5. **จังหวะการทำงาน:** รันต่อเนื่องครบ **Slices 1–5** ในรอบเดียวหลังอนุมัติ แล้วส่งมอบพร้อมหลักฐาน `pytest`, `lint`, `typecheck`, `next build`, และ Playwright E2E

---

## 2. สถาปัตยกรรมเป้าหมายและเส้นทางข้อมูล

```mermaid
flowchart LR
    subgraph CLI["1. Python Research CLI (python -m football_engine)"]
        SEED["seed-synthetic / CSV"] --> ADM["Admission Gate\nLicense · Deny 2025/26 · Quarantine"]
        ADM --> STORE[("Parquet Snapshots\n+ DuckDB Reader")]
        STORE --> ASOF["As-Of Feature Snapshot\nobserved_at <= data_cutoff_at"]
        ASOF --> FC["Forecast Engine\nDixon-Coles + Elo + AHI\nMatrix sum 1.0 ± 1e-8"]
        STORE --> REV["Append-Only Result Revisions"]
        FC --> WF["Leak-Free Walk-Forward\nSame-Day Group Split · Paired Baseline"]
        REV --> WF
        FC --> PUB["Projection Publisher\nSchema + SHA-256 Manifest"]
        WF --> PUB
    end

    subgraph SERVING["2. Immutable Local Release"]
        PUB --> REL[("data/releases/<release_id>/\n+ active.json atomic pointer")]
    end

    subgraph WEB["3. Next.js 14 Local Research Preview (127.0.0.1:3000)"]
        REL --> READER["Server Release Reader\nSingle Pinned Release / Request"]
        READER --> API["Next.js Route Handlers\n/api/v1/today, /fixtures/[id],\n/teams/[id], /research/experiments, /data/sources"]
        READER --> PAGES["8 Research Routes\n/today · /matches/[id] · /teams/[id] · /lab\n/backtests · /performance · /data · /settings"]
    end
```

### สรุปการตัดสินใจด้านสถาปัตยกรรม (`ADR MB2-01` – `MB2-05`)

| ADR | การตัดสินใจ | เหตุผลและเงื่อนไข |
| :--- | :--- | :--- |
| `MB2-01` | Python CLI บนเครื่อง + Next.js loopback (`127.0.0.1`) | งานวิจัยส่วนบุคคล งบ `฿0`, ไม่ต้องเปิด Worker/Redis ตลอดเวลา |
| `MB2-02` | Parquet snapshots + DuckDB แยกจาก SQLite เดิม | Replay ซ้ำได้ด้วย manifest hash และคง SQLAlchemy `v1.2` ไว้ไม่ให้พัง |
| `MB2-03` | Immutable JSON Release + atomic `active.json` pointer | Rollback ได้ทันทีเมื่อตรวจไม่ผ่าน, หน้าเว็บ Zero N+1 |
| `MB2-04` | Append-only revisions + แยก `ISSUED` vs `HISTORICAL_REPLAY` | ป้องกัน future leakage และรองรับการเลื่อนเตะ/แก้ผลย้อนหลัง |
| `MB2-05` | แยก Research Result ออกจาก Model Promotion | `2024/25` ใช้พัฒนาซ้ำ, `2025/26` ล็อกเป็น holdout |

---

## 3. จุดบกพร่องบน `main` ที่ยืนยันแล้วและต้องแก้ใน `v2`

| ความรุนแรง | ตำแหน่งบน `main` | อาการและรากเหง้า (Root Cause) | การแก้ไขใน `meBall 2.0` |
| :--- | :--- | :--- | :--- |
| **Critical** | `apps/worker/tasks.py#L169`, `football_engine/db/models.py#L122` | Query ประวัติกรองแค่ `kickoff` + `FINISHED` โดยไม่ตรวจ `FixtureResult.observed_at` และสร้างประวัติจำลอง 3 นัดเมื่อหาไม่เจอ (Future Leakage) | ใช้ `as_of_results(cutoff_utc, mode)` ตรวจ `observed_at <= data_cutoff_at` และคืน `ABSTAIN` เมื่อไม่พอ |
| **Critical** | `football_engine/evaluation/walk_forward.py#L17` | แบ่ง fold ตามจำนวนแถว ทำให้ `train` และ `test` อยู่วัน/timestamp เดียวกันได้ (Same-Day Leakage) | Group split ตามวัน/cutoff และทดสอบความคงเดิมเมื่อสลับลำดับคู่วันเดียวกัน |
| **High** | `apps/web/app/page.tsx#L25` | ฝัง arrays ของ fixture/prediction ตัวอย่างไว้ในหน้าหลักโดยตรง | อ่านจาก Immutable JSON Release ผ่าน Server Reader และเก็บตัวอย่างไว้ใน `/lab` พร้อมป้าย `DEMO` |
| **High** | `apps/api/routers/predictions.py#L9`, `football_engine/prediction/engine.py#L251` | Default เป็น sandbox และ hardcode `CALIBRATED` โดยไม่อ้าง calibration artifact | สถานะ calibration ต้องผูกกับ artifact/policy จริง (`UNVALIDATED_RESEARCH` จนกว่าจะผ่านการรับรอง) |
| **High** | `apps/worker/scheduler.py#L161` | กำหนด lineup `CONFIRMED` จากชื่อ horizon (`T-1h`) แทนหลักฐานยืนยัน | ยืนยัน `CONFIRMED` เฉพาะเมื่อมี lineup event ที่ `observed_at <= data_cutoff_at` |
| **Medium** | `apps/api/main.py#L45` | `/health` คืนสถานะ DB/Redis แบบ hardcoded | รายงาน readiness จาก `active.json`, `schema_version`, และ freshness จริง |

---

## 4. แผนการเปลี่ยนแปลงราย Slice (Proposed Changes)

### Slice 1 — Workspace Sync, Branch Setup & Dependencies (`WP-01`)
- Checkout branch `feature/meball-v2` (ต่อจาก `4427434`)
- นำเอกสารจาก `wip/docs-and-outputs-20261206:outputs/` (`implementation_plan.md`, `meball-architecture/BLUEPRINT.md`, `meball-architecture/plan.md`) มาจัดเก็บใน `docs/v2/`
- **`[MODIFY]` `pyproject.toml`**: เพิ่ม `duckdb>=1.1.0` และ `pyarrow>=17.0.0` ใน `[project.dependencies]` และติดตั้งลงสภาพแวดล้อม Python
- **Baseline Gate:** รัน `python -m pytest tests/`, `npm --prefix apps/web run lint`, `typecheck`, `build` และ Playwright shell test ให้ผ่านก่อนเริ่ม Slice 2

---

### Slice 2 — Data Admission, Canonical Identity & Parquet/DuckDB Store (`WP-02`)
สร้างแพ็กเกจใหม่ `football_engine/research/` โดยแยกอิสระจาก FastAPI และ SQLAlchemy:
- **`[NEW]` `football_engine/research/__init__.py`**
- **`[NEW]` `football_engine/research/contracts.py`**:
  - Pydantic v2 DTOs: `SourceManifest`, `CanonicalFixture`, `FixtureRevision`, `ResultRevision`, `QuarantineRecord`, `ForecastRecord`, `ScoreDistributionPayload`, `AHISettlementRow`, `ExperimentRunSummary`, `ReleaseManifest`
  - แยก `issuance_mode` (`ISSUED` | `HISTORICAL_REPLAY`) และ `disposition` (`AVAILABLE` | `ABSTAIN` | `DATA_BLOCKED` | `INVALID`) แบบ mutually exclusive
- **`[NEW]` `football_engine/research/admission.py`**:
  - Allowlist 5 รายการ: `{"EPL", "SERIE_A", "BUNDESLIGA", "UCL", "UEL"}`
  - **Hard Season Policy Gate:** ปฏิเสธ manifest หรือแถวที่อ้างฤดูกาล `2025/26` (`2025/26`, `2025-26`, `2025/2026`) ด้วยรหัส `DATA_BLOCKED:SEASON_2025_26_FORBIDDEN` ก่อนเขียนลง store
  - สร้าง Deterministic Canonical IDs จาก `(source_id, entity_kind, provider_id)` และส่งแถวซ้ำ/ขาดฟิลด์/alias คลุมเครือลง `quarantine.parquet`
  - `generate_synthetic_dataset()`: สร้างชุดข้อมูลจำลองแบบ deterministic (`2023/24`–`2024/25`) ครบทั้ง 5 รายการ พร้อมเคสทดสอบ kickoff revision, retroactive result revision, นัดชิงสนามกลาง, cold-start team, และไฟล์ทดสอบ `2025/26` ที่ต้องถูกบล็อก
- **`[NEW]` `football_engine/research/store.py`**:
  - จัดเก็บ Parquet ภายใต้ `data/research/<dataset_version>/` (`fixtures.parquet`, `fixture_revisions.parquet`, `result_revisions.parquet`, `teams.parquet`, `quarantine.parquet`, `manifest.json`)
  - `ResearchStore` (DuckDB read-only query layer) พร้อม `as_of_results(cutoff_utc, mode)` และ `as_of_fixture_revision(fixture_id, cutoff_utc)`

---

### Slice 3 — Point-in-Time Forecast, AHI Settlement & Leak-Free Walk-Forward (`WP-03`–`WP-05`)
- **`[NEW]` `football_engine/research/ahi.py`**:
  - คำนวณ Asian Handicap Index (signed home quarter-lines `-2.0` ถึง `+2.0`) จาก joint score matrix $P(x, y)$ (regulation score)
  - แยก 5 ผลลัพธ์: `FW`, `HW`, `P`, `HL`, `FL` และแยก `void` ออกจาก `push`
  - ตรวจ mirror symmetry (`<= 1e-9`) และระบุ `line_origin` (`SYNTHETIC_PROXY | MANUAL_INPUT | DEMO`)
- **`[NEW]` `football_engine/research/forecast.py`**:
  - คำนวณ Elo + Dixon-Coles attack/defense จาก `as_of_results(cutoff_utc)` เท่านั้น
  - คุมผลรวม joint score matrix (`max_goals=8`) และ `1X2` within `1e-8`, บันทึก tail mass ที่ตัดก่อน normalize และ `input_manifest_hash`
  - Cold-start / low-coverage gate (`min_matches < 5` หรือ `coverage < 0.50`) คืน `disposition="ABSTAIN"`, `probabilities=None`, พร้อม `reason_codes`
- **`[NEW]` `football_engine/research/backtest.py`**:
  - Walk-Forward แบบ **Same-Day Group Split** (กันการตัดแบ่งวัน/timestamp เดียวกันและ invariant ต่อลำดับคู่วันเดียวกัน)
  - เทียบ `D02` (Dixon-Coles + Elo) กับ `E02` (Elo-only) และ `B00` (League Prior Baseline) บน **paired eligible matches ชุดเดียวกัน**
  - รายงานตัวหารแยก (`requested`, `eligible`, `forecasted`, `abstained`, `resolved`, `exclusions`)
  - คำนวณ `Log Loss`, `Brier Score`, `RPS`, `ECE` พร้อม 95% bootstrap confidence intervals ต่อตลาด (`1X2`, `OU_2_5`, `BTTS`, `AHI_PROXY`)
- **`[MODIFY]` `football_engine/__main__.py`**:
  - เพิ่ม CLI subcommands: `seed-synthetic`, `ingest`, `forecast`, `backtest`, `publish`, `restore`

---

### Slice 4 — Immutable JSON Publisher, Next.js Reader & Core UI (`WP-06`–`WP-07`)
- **`[NEW]` `football_engine/research/publisher.py`**:
  - Stage ไฟล์ลง `data/releases/.staging/<release_id>/`: `manifest.json` (พร้อม SHA-256 และขนาดไฟล์), `dates/<YYYY-MM-DD>.json` (Bangkok UTC+7), `fixtures/<fixture_id>.json`, `teams/<team_id>.json`, `experiments/index.json`, `experiments/<experiment_id>.json`, `performance/summary.json`, `data/sources.json`
  - Validate schema + hash ทุกไฟล์ก่อนสลับ `data/releases/active.json` แบบ atomic และรองรับคำสั่ง `restore --release-id <id>`
- **`[NEW]` `apps/web/lib/research/contracts.ts` & `apps/web/lib/research/reader.ts`**:
  - Server-side reader ที่ pin `active.json` **ครั้งเดียวต่อ request**, validate ID ด้วย regex (`^[a-zA-Z0-9_-]+$`), คืน envelope `{ data, meta, error }` (`200 / 404 / 422 / 503`)
- **`[NEW]` Next.js BFF Route Handlers**:
  - `apps/web/app/api/v1/today/route.ts`
  - `apps/web/app/api/v1/fixtures/[id]/route.ts`
  - `apps/web/app/api/v1/teams/[id]/route.ts`
  - `apps/web/app/api/v1/research/experiments/route.ts`
  - `apps/web/app/api/v1/data/sources/route.ts`
- **`[NEW]` UI Components (`apps/web/components/research/`)**:
  - `ResearchStateBanner.tsx` (รองรับ 5 states + ป้าย `HISTORICAL_REPLAY` / `DEMO`)
  - `LocaleContext.tsx` (`TH / EN` + `Asia/Bangkok`)
  - `ProbabilityBar.tsx`, `ScoreMatrixGrid.tsx` ($8\times8$), `AHITable.tsx`
- **`[MODIFY]` Core Routes**:
  - `apps/web/app/(research)/layout.tsx`
  - `apps/web/app/(research)/today/page.tsx`
  - `apps/web/app/(research)/matches/[id]/page.tsx`
  - `apps/web/app/(research)/teams/[id]/page.tsx`

---

### Slice 5 — Remaining 5 Research Routes, `/` Cutover & Full QA (`WP-08`, `WP-12`–`WP-13`)
- **`[MODIFY]` 5 หน้าวิจัยที่เหลือ**:
  - `apps/web/app/(research)/lab/page.tsx` (interactive simulator พร้อมป้าย `DEMO — NOT RECORDED IN FORECAST LEDGER`)
  - `apps/web/app/(research)/backtests/page.tsx` (paired baseline comparison, metrics + 95% CI, denominators & exclusions)
  - `apps/web/app/(research)/performance/page.tsx` (resolved ledger, calibration bins, abstention audit)
  - `apps/web/app/(research)/data/page.tsx` (admitted sources, hashes, `2025/26` policy lock status, active release, quarantine log)
  - `apps/web/app/(research)/settings/page.tsx` (`TH/EN`, `Asia/Bangkok`/`UTC`, release diagnostics)
- **`[MODIFY]` `apps/web/app/page.tsx`**: redirect `/` → `/today` หลังครบ 8 หน้าผ่านการตรวจรับ
- **`[NEW]` Automated Tests**:
  - `tests/test_research_admission.py`
  - `tests/test_research_forecast_ahi.py`
  - `tests/test_research_walk_forward.py`
  - `tests/test_research_publisher.py`
  - ขยาย `apps/web/tests/research-shell.spec.ts` ให้ตรวจครบ 8 routes, `/` redirect, `390px` mobile overflow, `>= 44px` touch targets, keyboard navigation, `TH/EN`, และป้าย `DEMO`

---

## 5. แผนการตรวจสอบ (Verification Plan)

### Automated Tests
1. **Python Full Suite (`v1.2` + `v2`):**
   ```powershell
   python -m pytest tests/
   ```
2. **End-to-End Local CLI Pipeline:**
   ```powershell
   python -m football_engine seed-synthetic --out data/raw/synthetic
   python -m football_engine ingest --source data/raw/synthetic --dataset-version synth-v1
   python -m football_engine forecast --dataset-version synth-v1 --mode historical_replay
   python -m football_engine backtest --dataset-version synth-v1 --experiment-id exp-synth-v1
   python -m football_engine publish --dataset-version synth-v1 --experiment-id exp-synth-v1
   ```
3. **Web Lint, Typecheck & Production Build:**
   ```powershell
   npm --prefix apps/web run lint
   npm --prefix apps/web run typecheck
   npm --prefix apps/web run build
   ```
4. **Playwright E2E Suite:**
   ```powershell
   npm --prefix apps/web run test
   ```

### Manual Verification
- เปิด `http://127.0.0.1:3000` ตรวจ redirect ไป `/today`, สลับ `TH / EN`, ตรวจตาราง Score Matrix $8\times8$ และ AHI ใน `/matches/[id]`, ตรวจคู่แข่งสถานะ `ABSTAIN`, ตรวจ paired comparison ใน `/backtests`, และตรวจสถานะบล็อก `2025/26` + release hash ใน `/data`

---

## 6. เงื่อนไขที่ต้องหยุดเพื่อ Re-plan (Re-plan If)

- `pip install duckdb pyarrow` ไม่มี prebuilt wheel สำหรับ Python `3.14.7` บน Windows และต้องเปลี่ยนไปใช้ venv Python `3.12`/`3.13` หรือ backend ทางเลือก
- `apps/web` เกิด peer dependency conflict ระหว่าง Next.js `14.2` / ESLint / Playwright ทำให้ `next build` ไม่ผ่าน
- มีเทสต์ `v1.2` เดิมใน `tests/` ล้มเหลวจากการแก้ไขโมดูลร่วม
