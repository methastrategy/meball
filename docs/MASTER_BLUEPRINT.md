# meBall
## Master Technical Blueprint v1.2

> Project root (Windows): `D:\METHA\Projects\meWebapps\meball`
> Blueprint location: `D:\METHA\Projects\meWebapps\meball\docs\MASTER_BLUEPRINT.md`
> สถานะ: Active Architecture & Implementation Specification (v1.2: SofaScore-Grade Live Match Centre + Quant Intelligence)
> เป้าหมาย: เอกสารหลักสำหรับ Codex / Antigravity และทีมพัฒนา
> ภาษา UI: ไทย / อังกฤษ | Timezone: Asia/Bangkok (เก็บข้อมูล UTC)

## 1. Product vision

สร้าง Football Quant Intelligence & Live Match Centre Platform ครบวงจรที่ผสานความแม่นยำทางสถิติเข้ากับประสบการณ์ตรวจผลบอลสดระดับเดียวกับ SofaScore, FotMob, และ FlashScore:
- **Live Match Centre**: ผลบอลสดแบบ Real-Time, เวลาแข่งขันและทดเวลาบาดเจ็บ, ไทม์ไลน์เหตุการณ์การแข่งขัน (ประตู, แอสซิสต์, ใบเหลือง-แดง, การเปลี่ยนตัว, คำตัดสิน VAR), สถิติเปรียบเทียบในเกม (Possession, xG, Shots on Target, Big Chances), กราฟแรงกดดันการบุก (Attack Momentum), แผนผังผู้เล่นบนสนาม 2D พร้อมคะแนนความสามารถสด (Live Player Ratings), สถิติ Head-to-Head และตารางคะแนนสดเสมือน (Live Standings)
- **Quant Intelligence Engine**: การพยากรณ์ก่อนแข่งและระหว่างแข่ง (Dixon-Coles Bivariate Poisson, Dynamic Elo, Form Decay, Player Impact), ประวัติความน่าจะเป็นสด (Live Probability Timeline), และ Remaining Goal Intensity โดยแยกข้อมูลเหตุการณ์สดเชิงประจักษ์ออกจากโมเดลพยากรณ์อย่างเคร่งครัด ปราศจากการเสกตัวเลขหรือความเห็นมโน

| Module | Scope |
|---|---|
| Live Score & Match Centre | Fixtures, live clock, aggregate scores, interactive event timeline, VAR reviews, in-play statistics, attack momentum, 2D pitch lineups & player ratings, H2H, live table |
| Pre-match Prediction | 1X2, score distribution, expected goals, goal difference, totals |
| Live Prediction | In-play probability timeline, conditional goal intensity decay, score state update |
| Team / Player Intelligence | Current form, squad, injuries, replacement impact, tactics |
| League Intelligence | Cross-league strength, opponent-adjusted form |
| News Intelligence | Verified, time-stamped facts and source citations |
| Market Benchmark | Football-only vs market-implied probability |
| External Consensus | Compare authorized external predictions |
| Backtesting Lab | Chronological evaluation, calibration, experiments |
| Data Center | Provider health, quotas, provenance, quality, job monitoring |

```mermaid
flowchart TD
 A[Authorized football APIs and historical datasets] --> D[Ingestion and scheduling]
 B[Official news and licensed feeds] --> D
 C[Authorized market snapshots] --> D
 D --> E[Normalization and entity resolution]
 E --> F[(PostgreSQL and feature snapshots)]
 E --> G[Raw data storage]
 F --> H[Prediction engine]
 H --> I[API and realtime service]
 F --> I
 I --> J[Web dashboard]
 H --> K[Immutable prediction history]
 K --> L[Evaluation and model registry]
 L --> H
```

## 2. Technology stack

| Layer | Proposed choice |
|---|---|
| Web | Next.js, TypeScript, Tailwind CSS, shadcn/ui |
| Charts and fetching | ECharts or Recharts; TanStack Query |
| API | Python, FastAPI, Pydantic |
| Data | PostgreSQL, SQLAlchemy, Alembic; partition large time series when needed |
| Worker | Celery, Redis; one scheduler leader |
| Statistics | NumPy, SciPy, statsmodels, scikit-learn |
| ML | LightGBM, optional CatBoost / Bayesian models |
| Model registry | MLflow or versioned artifact storage |
| Authentication | Supabase Auth or Auth.js, validated server-side |
| Testing | Pytest, Vitest, Playwright |
| Operations | Docker, GitHub Actions, Sentry, OpenTelemetry |
| Hosting | Netlify or Vercel frontend; persistent backend/worker on VPS, Railway or Render |

Start with a modular monolith and independently deployable web, API and worker. Do not introduce Kubernetes or unnecessary microservices. Pin compatible dependencies in lockfiles after testing.

## 3. Data sources and API integration

Provider coverage, prices, quotas, licenses and endpoints must be verified against current official documentation before implementation. The following are proposed candidates, not active subscriptions or tested integrations.

| Source | Role | Reference |
|---|---|---|
| API-Football / API-Sports | Primary MVP fixtures, results, events, lineups, injuries, squads, standings, statistics | https://www.api-football.com/documentation-v3 |
| Sportmonks | Alternative production feed, advanced statistics and xG where licensed | https://docs.sportmonks.com/v3 |
| Football-Data.org | Basic fixtures, standings and results fallback | https://docs.football-data.org/ |
| Football-Data.co.uk | Historical CSV and market benchmarks | https://football-data.co.uk/data |
| StatsBomb Open Data | Selected competitions, event and shot data | https://github.com/hudl/open-data |
| ClubElo | External team-strength benchmark, availability must be checked | https://clubelo.com/ |
| UEFA | Official competition information and coefficient reference | https://www.uefa.com/nationalassociations/uefarankings/ |
| The Odds API | Licensed market snapshots and historical benchmark, subject to plan | https://the-odds-api.com/ |
| Official clubs / UEFA / FIFA | Team news and confirmed availability | Official club and competition websites |
| Forebet, PredictZ, BettingExpert, บ้านผลบอล, Siamsport | External predictions or editorial comparison only when permitted | Verify access and timestamp per source |
| FotMob, SofaScore, WhoScored, Transfermarkt | Reference statistics and squad context where usage is permitted | No assumed public API |

API-Football example base URL: `https://v3.football.api-sports.io`; server-side header `x-apisports-key`. Verify exact contracts against documentation:

| Data | Example endpoint |
|---|---|
| Fixtures | `/fixtures?date=YYYY-MM-DD` |
| Live | `/fixtures?live=all` |
| Match | `/fixtures?id=ID` |
| Statistics | `/fixtures/statistics?fixture=ID` |
| Events | `/fixtures/events?fixture=ID` |
| Lineups | `/fixtures/lineups?fixture=ID` |
| Player match stats | `/fixtures/players?fixture=ID` |
| Injuries | `/injuries?fixture=ID` |
| Standings | `/standings?league=ID&season=YEAR` |
| Team stats | `/teams/statistics?league=ID&season=YEAR&team=ID` |
| H2H | `/fixtures/headtohead?h2h=ID1-ID2` |
| Squads | `/players/squads?team=ID` |
| Coaches | `/coachs?team=ID` |
| Transfers | `/transfers?team=ID` |
| Coverage | `/leagues` |
| Provider prediction | `/predictions?fixture=ID` |

```python
from typing import Protocol

class FootballDataProvider(Protocol):
    async def get_fixtures(self, date): ...
    async def get_live_matches(self): ...
    async def get_match_details(self, fixture_id): ...
    async def get_lineups(self, fixture_id): ...
    async def get_team_statistics(self, team_id, season): ...
    async def get_injuries(self, fixture_id): ...
```

Implement API-Football, Sportmonks, Football-Data.org, historical CSV and mock adapters behind canonical contracts. Track coverage per competition/season/field. Keep raw payloads subject to license. Do not bypass paywalls or use undocumented private endpoints. No verified Neko88 API is assumed; authorized manual import is sufficient for market benchmarking.

## 4. Football prediction model

### 4.1 Model catalog

M0 naive baseline; M1 dynamic Elo; M2 league strength; M3 attack/defense; M4 Poisson/Dixon-Coles; M5 player impact; M6 tactical features; M7 ML; M8 external consensus; M9 ensemble; M10 live goal intensity; M11 calibration.

### 4.2 Dynamic Elo

$$E_H = (1+10^{(R_A-R_H-H)/400})^{-1}$$

$$R_{new}=R_{old}+K(S-E)$$

S = 1 win, 0.5 draw, 0 loss. E is expected result score, not win probability. Fit K, home advantage and goal-difference scaling using historical validation; support promotion/relegation, season regression and uncertainty for new teams.

### 4.3 League strength and opponent adjustment

Learn cross-league offsets from inter-league fixtures using hierarchical regularization. UEFA coefficients are auxiliary context, not direct multipliers. Avoid double counting league and team ratings. Adjust each team's observed performance by expected performance against its actual opponent, venue and competition.

$$r_i=S_i-E_i$$

A draw versus a strong opponent can be more informative than a routine win against a weak one. Do not equate raw win streaks across different leagues.

### 4.4 Time decay and regime changes

$$w_i=2^{-t_i/h}$$

Test half-lives 15–180 days on validation data. Separate recent form from longer-term strength priors. Downweight performances before manager changes, substantial squad changes and tactical changes. H2H older than one year excluded by default; even recent H2H requires roster and coach relevance. Do not infer a tactical advantage from old results alone.

### 4.5 Attack and defense model

$$\log(\lambda_H)=\mu+h+a_H-d_A+\beta^TX_H$$

$$\log(\lambda_A)=\mu+a_A-d_H+\gamma^TX_A$$

Fit competition baseline, home advantage, attack and defense effects with identifiability constraints, regularization and partial pooling. Features may include adjusted xG, player availability, rest and tactical data. Model expected goals are forecasts, distinct from provider post-match shot xG.

### 4.6 Score distribution

$$P(X=k)=e^{-\lambda}\lambda^k/k!$$

Dixon-Coles: multiply independent Poisson joint probabilities by tau for low scores:

| Score | tau |
|---|---|
| 0-0 | 1 - lambdaH * lambdaA * rho |
| 0-1 | 1 + lambdaH * rho |
| 1-0 | 1 + lambdaA * rho |
| 1-1 | 1 - rho |
| other | 1 |

Fit rho under non-negativity constraints. Expand score grid until omitted mass is below tolerance, then normalize and validate. Sum the same joint distribution for 1X2, goal difference, totals, BTTS, clean sheets and exact scores. Separate first-half model. Report top score and its probability separately from most likely aggregate 1X2 result. Never force them to agree by altering numbers manually.

## 5. Feature engineering

| Group | Features |
|---|---|
| Form | Last 3/5/10 matches, weighted opponent-adjusted residuals |
| Attack | Goals, npxG, shots, shots on target, conversion |
| Defense | xGA, goals conceded, shots allowed |
| Keeper | Saves, PSxG where available, goals prevented |
| Possession | Pass accuracy, progression, final-third entries |
| Pressing | PPDA, high turnovers, transition chances |
| Set pieces | Corner/free-kick xG where available |
| Venue | Home/away splits, neutral venue, travel |
| Schedule | Rest days, games in 7/14/30 days |
| Motivation | Competition stage, qualification scenarios |
| Squad | Availability, expected minutes, lineup continuity |
| Tactical | Formation, style, coach tenure, matchup features |
| Stability | Weighted residual variance, attack/defense consistency |

Missing fields must remain null with missing indicators; never substitute fabricated zeros. Features require provenance and point-in-time availability.

### Player impact

Compare each unavailable starter against the likely replacement, using normalized per-90 statistics, position-specific contribution, expected minutes / 90 and role importance. Avoid using market value as sole quality proxy. Use shrinkage for small samples. Model multiple probable lineups and average predictions weighted by scenario probability. Lineup states: PREDICTED, PROBABLE, CONFIRMED, UNAVAILABLE, UNKNOWN.

### Tactical matchup

Evaluate pressing vs buildup, possession vs low block, high line vs counters, crossing vs aerial defense, set-piece threat and wing matchups. Require event/tracking evidence for quantitative claims; otherwise label narrative as qualitative. Do not turn unverified LLM judgments into numeric features.

### Stability

Weighted variance of opponent-adjusted residuals measures inconsistency. Track separate attack, defense, lineup and tactical stability. Account for sample size and uncertainty; consistency is not a guarantee of future performance.

## 6. Machine learning and ensemble

Start with logistic regression and statistical score models; compare LightGBM, CatBoost, XGBoost, random forest and optional hierarchical Bayesian models. Avoid deep learning until sufficient data and validated improvement exist.

Maintain two distinct prediction tracks:

- FOOTBALL_ONLY: no market odds or market-derived features.
- MARKET_AWARE: calibrated comparison/ensemble with authorized market and external predictions.

$$P_{ensemble}=\sum_i w_iP_i,\quad w_i\ge0,\quad\sum_iw_i=1$$

Learn weights on validation data; avoid assuming independent external sources. For coherent output, combine joint score distributions or reconcile marginal classifiers with a score distribution using validated constraints. Calibration methods: temperature scaling, multiclass calibration, isotonic or Platt for appropriate binary tasks. Keep calibration data separate from final test. Record model disagreement and uncertainty; abstain when evidence is inadequate.

## 7. Live football and live prediction

Ingest current score, clock, match period, live xG where available, shots, possession, cards, substitutions, VAR corrections and stoppage-time estimates. Use provider sequence IDs and event timestamps; support duplicate/out-of-order events, suspended games and corrections.

$$\lambda_{remaining}=\int_t^T r(u\mid X_u)du$$

Estimate remaining goal intensity conditional on score state, time, manpower and live evidence. Do not simply scale pre-match xG by remaining time. Fit separate live models using historical event timelines. Predict regulation-time result separately from extra time/penalties. Save immutable probability snapshots per minute and significant event. On VAR reversal reconcile event state and recompute. Show last update and stale status. Realtime SSE/WebSocket with reconnect and full-state resync; server polls provider once and fans out to users.

### 7.1 SofaScore-Grade Live Score & Match Centre Subsystem

meBall ยกระดับประสบการณ์ตรวจสอบผลบอลสด ให้ทัดเทียมกับแอปพลิเคชันชั้นนำระดับโลกอย่าง SofaScore, FotMob, และ FlashScore โดยรวมศูนย์ข้อมูลสดเชิงประจักษ์ (Empirical In-Play Facts) ไว้ในที่เดียว:

```mermaid
flowchart LR
    subgraph Live Providers
        P_LIVE[API-Football / Sportmonks Live SSE / Polling]
    end

    subgraph Live Ingestion Engine
        IN_PARSE[Event & Timestamp Parser]
        VAR_H[VAR Reconciler & Sequence Tracker]
        MOM_C[Momentum Calculator]
    end

    subgraph Live Data Store
        MEM_PUB[In-Memory SSE Stream & Replay Buffer]
        DB_EVENT[(fixture_events & match_team_stats)]
    end

    subgraph SofaScore-Grade Match Centre
        SCORE[Live Scoreboard & Stoppage Clock]
        FEED[Interactive Event Timeline]
        BARS[Comparative In-Play Stats]
        MOM_G[Attack Momentum Wave Graph]
        PITCH[2D Tactical Lineup & Player Ratings]
        H2H_M[Head-to-Head & Form Residuals]
        STAND[Virtual In-Play Live Standings]
    end

    P_LIVE --> IN_PARSE --> VAR_H --> MEM_PUB & DB_EVENT
    IN_PARSE --> MOM_C --> MEM_PUB
    MEM_PUB --> SCORE & FEED & BARS & MOM_G & PITCH & H2H_M & STAND
```

#### 1. Live Match Status & Scoreboard Engine
- **Period Codes**: `SCHEDULED` (นับถอยหลัง), `1H` (ครึ่งแรก), `HT` (พักครึ่ง), `2H` (ครึ่งหลัง), `ET` (ต่อเวลาพิเศษ), `BT` (พักครึ่งต่อเวลา), `P` (ดวลจุดโทษ), `FT` (จบเกม), `AET` (จบหลังต่อเวลา), `AP` (จบหลังดวลจุดโทษ), `PST` (เลื่อนแข่ง), `ABD` (ยกเลิก), `SUSP` (ระงับชั่วคราว)
- **Clock & Stoppage Time**: นาฬิกาเดินสดวินาทีต่อวินาที พร้อมแสดงเวลาทดเจ็บชัดเจน (เช่น `45+2'`, `90+5'`)
- **Aggregate & Shootout Scores**: สกอร์รวมสองนัด (เช่น `Agg: 3-2`) สำหรับฟุตบอลถ้วยเหย้า-เยือน และสกอร์จุดโทษตัดสิน

#### 2. Interactive Match Event Timeline (Chronological Feed)
- **เหตุการณ์การแข่งขัน**:
  - `GOAL`: นาที, ผู้ทำประตู, ผู้แอสซิสต์, ประเภท (ประตูธรรมดา, ลูกจุดโทษ `(P)`, ทำเข้าประตูตัวเอง `(OG)`)
  - `PENALTY_MISSED`: จุดโทษพลาด (ยิงข้ามคาน / โดนเซฟ)
  - `CARD`: ใบเหลือง, ใบเหลืองที่สองกลายเป็นแดง, ใบแดงโดยตรง
  - `SUBSTITUTION`: ผู้เล่นเข้า, ผู้เล่นออก, นาทีที่เปลี่ยนตัว
  - `VAR_DECISION`: คำตัดสิน VAR (เช่น ริบประตูเนื่องจากล้ำหน้า / ให้จุดโทษหลังดูจอ / ยกเลิกใบแดง)
- **Visual Event Chips**: แยกสีและไอคอนตามมาตรฐาน UI กีฬาสากล พร้อมแอนิเมชันกระพริบเมื่อมีเหตุการณ์เกิดใหม่ภายใน 60 วินาที

#### 3. Live In-Play Statistics Comparison (Comparative Stats Bar)
เปรียบเทียบสถิติสองทีมแบบ Dual-Bar (แถบซ้าย-ขวา) ครอบคลุม:
- **การครองบอล (Ball Possession %)**: ผลรวม 100%
- **โอกาสทำประตู**: Total Shots, Shots on Target, Shots off Target, Blocked Shots
- **คุณภาพโอกาส (xG & Big Chances)**: Expected Goals (xG) สด, โอกาสทองที่สร้างได้ (Big Chances Created), โอกาสทองที่พลาด (Big Chances Missed)
- **การกระจายเกม**: ลูกเตะมุม (Corners), การล้ำหน้า (Offsides), การฟาวล์ (Fouls)
- **เกมรับและผู้รักษาประตู**: เซฟประตู (Goalkeeper Saves), แย่งบอลสำเร็จ (Tackles Won %), ชนะลูกกลางอากาศ (Aerial Duels Won %)
- **การผ่านบอล**: การผ่านบอลทั้งหมดและ % ความแม่นยำ (Passes & Pass Accuracy %)

#### 4. Attack Momentum Flow (กราฟแรงกดดันการบุก)
- กราฟคลื่นโมเมนตัมแบบนาทีต่อนาที $M(t) \in [-100, +100]$:
  - ค่าบวก ($+1$ ถึง $+100$): ทีมเหย้าครองเกมบุกและสร้างโอกาสอันตราย (Dangerous Attacks)
  - ค่าลบ ($-1$ ถึง $-100$): ทีมเยือนครองเกมบุก
- ช่วยให้ผู้ใช้เห็นภาพจังหวะเกมพลิก (Turning Points) ได้ทันทีโดยไม่ต้องดูถ่ายทอดสด

#### 5. 2D Tactical Pitch Lineup Visualizer & Live Player Ratings
- **สนามฟุตบอล 2 มิติ (Tactical Pitch)**:
  - วาดผังตัวจริง 11 คนตามฟอร์เมชันจริง (เช่น 4-3-3, 4-2-3-1, 3-5-2) ด้วยพิกัด $(x, y)$ บนสนาม
  - โหนดผู้เล่น: เบอร์เสื้อ, ชื่อสั้น, ปลอกแขนกัปตัน `(C)`, สัญลักษณ์ประตู/ใบเหลือง-แดง
  - **Live Player Rating**: คะแนนผลงานสดของผู้เล่นแต่ละคน (มาตราส่วน 1.0 - 10.0 เช่นเดียวกับ SofaScore) อิงจากการเข้าปะทะ, คีย์พาส, เซฟ, และความผิดพลาด
- **Substitutes & Team Staff**:
  - รายชื่อตัวสำรองบนม้านั่ง (Substitutes Bench) พร้อมคะแนนเมื่อถูกเปลี่ยนลงสนาม
  - หัวหน้าผู้ฝึกสอน (Manager / Coach)
  - รายชื่อผู้เล่นที่หมดสิทธิ์ลงสนาม (Injuries & Suspensions) พร้อมเหตุผลและกำหนดการคืนสนาม

#### 6. Head-to-Head (H2H) & Virtual In-Play Live Standings
- **Head-to-Head**: บันทึกสถิติเจอกัน 5-10 นัดหลังสุด สกอร์ ประตูรวม และสถิติชนะ/เสมอ/แพ้
- **Virtual In-Play Standings (ตารางคะแนนสด)**:
  - อัปเดตอันดับ, แต้ม, และผลต่างประตูได้เสียแบบ Real-Time ตามสกอร์ที่กำลังแข่งขันในขณะนั้น
  - แฟล็กแสดงการเลื่อน/ตกอันดับชั่วคราว (Live Rank Shift $\uparrow / \downarrow$)

#### 7. The Quant Synergy Advantage
ความแตกต่างที่ meBall เหนือกว่า SofaScore/FotMob:
- SofaScore รายงานเฉพาะ *สิ่งที่เกิดขึ้นแล้ว* (Descriptive)
- meBall รวมทั้ง **สิ่งที่เกิดขึ้นแล้ว (SofaScore-Grade Facts)** และ **ความน่าจะเป็นทางคณิตศาสตร์ข้างหน้า (Predictive Intelligence)**:
  - กราฟเส้นแนวโน้มความน่าจะเป็นสด 1X2 ตลอด 90 นาที
  - Remaining Goal Intensity Decay $\lambda_{remaining}(t)$
  - การกระจายความน่าจะเป็นสกอร์สุดท้ายที่ปรับตัวตามเกมจริง โดยไม่มโนเปอร์เซ็นต์

## 8. Website and UI/UX

Professional sports analytics dashboard, responsive desktop/mobile, Thai/English, accessible charts and tables. Distinguish verified live data, delayed data, demo and unavailable data. Provide loading, empty, error, stale and insufficient-data states.

| Route | Contents |
|---|---|
| `/dashboard` | Today's matches, live count, upcoming games, model summary, news, provider health |
| `/live` | Live score feed, match clock, league filters, active match momentum cards |
| `/fixtures` | Date picker, league groupings, timezone selector, results and favorites |
| `/matches/[matchId]` | **SofaScore-Grade Unified Match Centre**: Live Score Header, Clock/Stoppage Ticker, 7 Sub-tabs: (1) Match Centre (Live Events & Key Stats), (2) Lineups (2D Tactical Pitch & Ratings), (3) In-Play Stats, (4) Attack Momentum, (5) H2H & Form, (6) Live Standings Table, (7) Quant Prediction Lab |
| `/predictions` | Filter by date, competition, model version, coverage and uncertainty |
| `/teams/[teamId]` | Elo, attack/defense, coach, squad, availability, consistency, history |
| `/players/[playerId]` | Position, minutes, per-90 metrics, role, ratings history and availability |
| `/leagues` | Standings, live virtual standings, league strength, competition coverage |
| `/news` | Source-linked news and verification status |
| `/comparison` | Side-by-side team/match comparison |
| `/market` | Market and external benchmark snapshots |
| `/lab/backtesting` | Experiment configuration, chronological results, calibration |
| `/performance` | Accuracy, Brier, log loss, sample size, model comparison |
| `/favorites` | Saved teams and fixtures |
| `/settings` | Language, timezone, preferences |
| `/admin/data` | Provider health, quota, data quality, mappings, ingestion jobs |

Match detail must display model version, prediction timestamp, data cutoff, probabilities, top scores, expected goals, lineup certainty, coverage, major contributing factors, counterarguments, source URLs and last update. Avoid deceptive confidence badges and unsupported precision.

## 9. Database and provenance

PostgreSQL canonical IDs (UUID), foreign keys, migrations, uniqueness constraints, indexes on fixture date/status/team, snapshot time, provider mappings. Redis only cache/queue; durable records in PostgreSQL or object storage.

| Domain | Tables |
|---|---|
| Reference | countries, competitions, seasons, competition_seasons, teams, team_aliases, players, coaches, venues |
| Membership | squad_memberships, coach_memberships, transfers |
| Matches | fixtures, fixture_results, fixture_events, fixture_lineups, match_team_stats, match_player_stats |
| Context | standings_snapshots, injury_reports, team_ratings, league_ratings, player_ratings |
| Features | feature_snapshots, news_articles, news_entities, market_snapshots, external_predictions |
| Models | model_versions, prediction_runs, predictions, live_predictions, score_probabilities, prediction_evaluations |
| Experiments | backtest_runs, backtest_metrics |
| Operations | data_providers, provider_entity_map, ingestion_jobs, data_quality_issues, audit_logs |
| Users | users, user_preferences, favorites |

Store `event_time`, `effective_from`, `source_published_at`, `observed_at`, `ingested_at`, `updated_at`, `source_id`, `source_record_id` as applicable. Point-in-time joins must use what was known at prediction cutoff, not merely event date. Never overwrite historical predictions. Canonical entity matching uses provider IDs first, fuzzy name matching only as suggestion; separate women's, youth and reserve teams.

```sql
CREATE TABLE predictions (
 id UUID PRIMARY KEY,
 fixture_id UUID NOT NULL REFERENCES fixtures(id),
 model_version_id UUID NOT NULL REFERENCES model_versions(id),
 feature_snapshot_id UUID NOT NULL REFERENCES feature_snapshots(id),
 prediction_type TEXT NOT NULL,
 predicted_at TIMESTAMPTZ NOT NULL,
 data_cutoff_at TIMESTAMPTZ NOT NULL,
 home_win_probability DOUBLE PRECISION NOT NULL CHECK (home_win_probability BETWEEN 0 AND 1),
 draw_probability DOUBLE PRECISION NOT NULL CHECK (draw_probability BETWEEN 0 AND 1),
 away_win_probability DOUBLE PRECISION NOT NULL CHECK (away_win_probability BETWEEN 0 AND 1),
 expected_home_goals DOUBLE PRECISION,
 expected_away_goals DOUBLE PRECISION,
 data_quality_score DOUBLE PRECISION,
 prediction_status TEXT NOT NULL,
 CHECK (abs(home_win_probability+draw_probability+away_win_probability-1) < 0.00001),
 CHECK (data_cutoff_at <= predicted_at)
);
```

This is illustrative DDL; define referenced tables, indexes, constraints and abstention records in real migrations.

## 10. Internal API contract

Version `/api/v1`; OpenAPI-generated frontend types; pagination, stable sorting, validated filters, UTC ISO timestamps and consistent errors.

Public GET endpoints:
- Fixtures & Live Scoreboard: `/fixtures`, `/fixtures/live`, `/fixtures/live/stream` (SSE), `/fixtures/{id}`
- SofaScore-Grade Match Centre:
  - `/fixtures/{id}/match-center`: Complete consolidated live package (score, clock, events, stats, lineups, momentum, standings)
  - `/fixtures/{id}/events`: Chronological events timeline with VAR review outcomes
  - `/fixtures/{id}/statistics`: Comparative in-play stats (possession, shots on target, xG, corners, big chances, pass %)
  - `/fixtures/{id}/lineups`: 2D Tactical pitch formations, player nodes, live ratings, substitutes & missing players
  - `/fixtures/{id}/momentum`: Attack momentum wave series ($M(t) \in [-100, +100]$)
  - `/fixtures/{id}/h2h`: Historical head-to-head records and form comparison
  - `/competitions/{id}/standings/live`: Virtual in-play live league table
- Quant Intelligence: `/predictions/{id}`, `/features/analysis/{id}`, `/features/snapshots/generate`, `/features/snapshots/latest/{id}`, `/market/devig`
- Teams & Players: `/teams/{id}`, `/teams/{id}/ratings`, `/teams/{id}/form`, `/players/{id}`, `/competitions`, `/competitions/{id}/standings`, `/news`, `/models/performance`, `/search?q=...`.

Authenticated/admin: POST `/admin/sync`, `/admin/predictions/run`, `/admin/models/train`, `/admin/backtests`; GET `/admin/backtests/{id}`, `/admin/providers/health`, `/admin/jobs`, `/admin/data-quality`; PUT `/users/preferences`; POST `/users/favorites`; DELETE `/users/favorites/{id}`. Long-running work returns job ID (202); enforce authorization and idempotency.

Illustrative prediction response (not computed output):

```json
{
  "fixture_id": "demo_001",
  "prediction_type": "FOOTBALL_ONLY",
  "model_version": "demo-v1",
  "data_cutoff_at": "2026-11-27T12:00:00Z",
  "probabilities": {"home_win": 0.54, "draw": 0.26, "away_win": 0.20},
  "expected_goals": {"home": 1.65, "away": 0.88},
  "top_scores": [{"score": "1-0", "probability": 0.14}],
  "quality": {"data_coverage": 0.84, "lineup_status": "PREDICTED", "calibration_status": "UNVALIDATED"},
  "warnings": ["Starting lineups not confirmed"],
  "is_demo": true
}
```

Production probabilities must be mathematically consistent, finite and normalized. ABSTAIN responses carry reason codes rather than fabricated predictions.

## 11. Data ingestion and automation

| Job | Initial schedule (subject to quota and provider cadence) |
|---|---|
| Competitions, squads | Daily |
| Upcoming fixtures | Every 1–3 hours |
| Injuries/news | Every 15–60 minutes |
| Standings | After matches plus periodic reconciliation |
| Pre-match predictions | T-24h, T-6h, T-1h, confirmed lineup |
| Lineups | From T-90m, adaptive polling |
| Live score | 15–30 seconds when supported |
| Live prediction | Every minute and significant event |
| Final results | At final state and later reconciliation |
| Evaluation | After verified final result |
| Retraining | Scheduled after adequate new samples, never automatic promotion |

Daily live request estimate = ceil(active hours * 3600 / polling seconds) * requests per round. Eight hours at 30 seconds and one request per round = 960 requests, excluding all other calls. Enforce quota reservation, rate limiting, exponential backoff with jitter, retries, timeout, circuit breaker, dead-letter queue, idempotent writes, deduplication, health monitoring and schema-change alerts. Provider failover must preserve field semantics; never silently replace incompatible xG metrics. Show stale timestamps instead of pretending data is live.

## 12. AI news and match analyst

Pipeline: authorized source metadata → deduplication → entity extraction → structured facts → verification → feature eligibility → cited narrative. News categories: injury, suspension, transfer, coaching change, rotation, travel, weather, tactical change, confirmed lineup.

Structured records include `event_type`, `player_id`, `team_id`, `fixture_id`, `availability_status`, `verification`, `published_at`, `observed_at`, `source_url`, `requires_review`. Conflicting reports remain separate until resolved. Treat external text as untrusted data; reject instructions embedded in news.

LLM may use OpenRouter or another structured-output API. It must never invent fixtures, players, injuries, xG or probabilities; must use only cutoff-eligible evidence; cite sources and dates; explain model drivers and alternative scenarios; distinguish uncertainty and facts; never alter calculated numbers. Cache narratives by feature snapshot/model version. Verify generated structured output and numerical claims.

## 13. Backtesting and model evaluation

Metrics: 1X2 accuracy, exact-score accuracy, top-3 score accuracy, multiclass Brier score, log loss, ranked probability score, goal MAE/RMSE, calibration error, sample size, data/prediction coverage and market benchmark.

$$BS=\frac1N\sum_i\sum_c(p_{ic}-y_{ic})^2$$

$$LL=-\frac1N\sum_i\log(p_{i,y_i})$$

Use chronological walk-forward splits: train → validation/tuning → calibration → untouched future test. Prevent leakage from closing prices unavailable at cutoff, future lineups, corrected historical data, post-match xG and future ratings. Compare models on identical eligible fixtures and timestamps. Report by league, prediction horizon, favorite strength, lineup status and data coverage. Reliability diagrams need sample counts and uncertainty intervals. Evaluate abstentions separately.

Start with hundreds of matches for smoke tests, then thousands of matches across seasons for robust evaluation; sample targets are planning assumptions, not guarantees. Compare to naive baseline and market probabilities. No claimed improvement until out-of-sample evidence exists.

Post-match loop: verify final result → retrieve frozen prediction → calculate errors → compare predicted goals and realized xG when licensed → classify failures (missing data, model bias, variance, event shock) → update evaluation dataset → train challenger → validate → promote only if prespecified gates pass. Do not adjust the model to reproduce one night's 35 results.

Model registry fields: model ID/version, commit hash, dataset hash, feature schema, train/validation/test ranges, hyperparameters, calibration method, metrics, artifact URI, deployment status. Champion/challenger shadow testing and rollback are required. Keep historical forecasts unchanged.

## 14. Market benchmark and external consensus

Decimal implied probability q = 1/O; proportional de-vig p = q / sum(q). Compare Shin or power methods only after validation. Full-time 1X2 differs from handicap and totals, including pushes and split lines. Use joint score distribution for outcome categories; do not infer handicap outcome from single predicted score.

| Odds format | Decimal conversion |
|---|---|
| Decimal | O |
| Hong Kong | 1 + o |
| Malay positive | 1 + o |
| Malay negative | 1 + 1/abs(o) |
| Indonesian positive | 1 + o |
| Indonesian negative | 1 + 1/abs(o) |

Validate format and legal ranges before conversion. Store provider, market, period, line, selection, decimal odds, observed/source timestamps. Distinguish first observed, verified opening, current, closing and alternative lines. Simultaneous alternative lines are not evidence of price movement. Compare matched markets at identical timestamps. Market benchmark is a forecasting research tool, not guaranteed betting advice.

External predictions require source, published/observed time, methodology where known, fixture ID, probability/score type, source quality and correlation checks. Do not turn editorial picks into fabricated probabilities. Verify site coverage and permission; missing source is not a negative prediction.

## 15. Data quality, confidence and uncertainty

Separate outcome probability from data quality, lineup certainty, model agreement, calibration and prediction interval. Data quality score is a documented coverage/freshness/provenance rubric, not a win probability. Unvalidated models must be labeled. Use ABSTAIN / INSUFFICIENT_DATA when coverage or reliability falls below validated thresholds. Report uncertainty using bootstrap, posterior or scenario distributions as appropriate. Do not create arbitrary 80/100 confidence scores.

## 16. Repository architecture

```text
meball/
  apps/
    web/                 # Next.js app, components, hooks, types, tests
    api/                 # FastAPI routers, schemas, services, repositories
    worker/              # background tasks, scheduler, tests
  packages/
    contracts/
    shared-types/
    ui/
  football_engine/
    providers/
    ingestion/
    normalization/
    entity_resolution/
    data_quality/
    features/            # form, opponent, league, player, lineup, tactical
    models/              # baseline, elo, poisson, dixon_coles, ML, ensemble, calibration, live
    prediction/
    evaluation/
    backtesting/
    news_intelligence/
    market_benchmark/
    tests/
  database/migrations/
  database/seeds/
  configs/               # providers, competitions, models, scheduler YAML
  infrastructure/        # docker, deployment, monitoring
  docs/
    MASTER_BLUEPRINT.md
    ARCHITECTURE.md
    PRODUCT_REQUIREMENTS.md
    DATA_SOURCES.md
    API_SPEC.md
    DATABASE_SCHEMA.md
    MODEL_SPEC.md
    BACKTESTING.md
    UI_DESIGN_SYSTEM.md
    SECURITY.md
    ROADMAP.md
  scripts/
  .github/workflows/
  AGENTS.md
  README.md
  docker-compose.yml
  .env.example
  pyproject.toml
  package.json
```

```dotenv
APP_ENV=development
APP_TIMEZONE=Asia/Bangkok
DATABASE_URL=
REDIS_URL=
OBJECT_STORAGE_URL=
FOOTBALL_PROVIDER=api_football
API_FOOTBALL_KEY=
SPORTMONKS_API_TOKEN=
FOOTBALL_DATA_API_KEY=
ODDS_API_KEY=
NEWS_API_KEY=
OPENROUTER_API_KEY=
AI_ANALYST_MODEL=
JWT_SECRET=
SENTRY_DSN=
LIVE_POLL_INTERVAL_SECONDS=30
MODEL_REGISTRY_URI=
```

Never commit actual credentials or expose provider secrets through NEXT_PUBLIC variables.

## 17. Security, performance and engineering standards

Authentication/RBAC for admin routes; least-privilege DB accounts; rate limiting; Pydantic/Zod validation; parameterized queries; CORS/CSP/CSRF appropriate to authentication; SSRF protection and allowlisted provider URLs; prompt-injection protection; dependency/secret scanning; lockfiles; structured logs without secrets; observability; database backup and tested restore; data licensing review; WCAG 2.2 AA target; UTC storage with localized presentation.

Testing: unit tests for probability calculations, ratings, decay, odds normalization; integration tests for adapters, database, queues, auth and contracts; end-to-end tests for fixtures → match → prediction → evaluation. Load test realtime fans and API budgets.

### Acceptance gates

- [ ] 1X2 and score matrix normalize within tolerance and are nonnegative.
- [ ] Every feature has source and timestamp; no future leakage.
- [ ] Historical predictions are immutable and reproducible.
- [ ] Postponed, cancelled, abandoned matches and VAR corrections supported.
- [ ] Duplicate/out-of-order events and provider failures handled.
- [ ] Quota exhaustion and stale data states visible.
- [ ] No secrets in browser, logs or repository.
- [ ] Demo isolated from production.
- [ ] Out-of-sample validation before model promotion.
- [ ] Backup restore and rollback tested.

## 18. Deployment and cost

Deploy frontend separately from persistent FastAPI and worker processes. Netlify/Vercel may serve web UI, but continuous live polling and model training belong on persistent workers or suitable compute. Use managed PostgreSQL/Redis or Docker local initially; object storage for artifacts; HTTPS, health/readiness endpoints, monitoring and scheduled backups. CI runs lint, types, unit/integration tests and migration checks; deploy staging first.

Cost planning: free historical datasets and limited API access are sufficient for prototype, not guaranteed all-league live/xG production. Check provider quotas and licensing before purchase; estimate fixtures per day, per-fixture detail calls, polling cadence, cache hit rate, storage, traffic and LLM budget. No subscription prices are guaranteed by this blueprint.

## 19. Development roadmap

| Phase | Work | Gate |
|---|---|---|
| 1 Foundation | Monorepo, web/API, Docker, CI | Local vertical setup works |
| 2 Data integration | Provider, canonical fixture/team mapping | Real fixtures persisted and displayed |
| 3 Warehouse | Historical imports, temporal provenance | Valid training dataset |
| 4 Baseline | Elo, attack/defense, Poisson/DC | Coherent score matrix and tests |
| 5 Features | League, opponent, player availability | Point-in-time feature snapshots |
| 6 Evaluation | Walk-forward, calibration | Reproducible baseline report |
| 7 Web UI | Dashboard and match centre | Real data responsive pages |
| 8 Live feed | Event reconciliation, SSE | Correct live state under failures |
| 9 Live model | Conditional intensity | Held-out live evaluation |
| 10 News | Verified facts and AI narrative | Cited output with no invented stats |
| 11 ML ensemble | Challenger and market comparison | Validation improvement or retain baseline |
| 12 Hardening | Security, load, backup | Production acceptance review |

MVP: five major European leagues and UEFA competitions where provider coverage permits; fixtures/results, team ratings, Elo/DC, match analysis, history, backtest. First complete vertical slice: provider → normalization → PostgreSQL → FastAPI → frontend. Add advanced models and live features only after that slice works.

## 20. Master implementation directive for Coding Agents

Act as principal software architect, senior full-stack engineer, football data engineer, quantitative researcher and security reviewer. Treat this document as proposed requirements, not proof of implemented capabilities.

1. Work within the existing project root `D:\METHA\Projects\meWebapps\meball`. Inspect existing repository, working features and constraints before modifying files; preserve working modules. Do not create a nested project directory or modify sibling projects. If using WSL, resolve the equivalent path `/mnt/d/METHA/Projects/meWebapps/meball` and verify it exists first.
2. Create AGENTS.md, architecture decisions, implementation milestones, data contracts and acceptance tests.
3. Implement phases 1 and 2 first, with the smallest real-data vertical slice. No placeholder production data.
4. Use canonical provider adapters, secure server-side secrets, strict point-in-time provenance and immutable predictions.
5. Implement mathematical predictions separately from LLM narrative; derive coherent 1X2 and score outcomes from tested distributions.
6. Adjust recent form by league/opponent quality, roster and coach changes; exclude stale H2H by default.
7. Maintain separate football-only and market-aware forecasts; check external-source overlap and licensing.
8. Use chronological validation, calibration and uncertainty; abstain when data is inadequate. Never claim untested accuracy.
9. Implement responsive Thai-English pages, stale/error/empty states and source timestamps.
10. Test every module; report changed files, migrations, actual test results, unresolved issues and next-phase readiness. Do not claim work done if not verified.

Before any implementation, identify needed credentials and infrastructure. Use mock fixtures only in isolated tests/dev with explicit labels. At each phase gate, stop and report failures; avoid architectural churn and unnecessary dependencies. Document decisions and changes in docs. Do not advance to advanced ML until foundation and evaluation pipeline work.

## 21. References and research

- Dixon & Coles (1997), Modelling Association Football Scores and Inefficiencies in the Football Betting Market: https://doi.org/10.1111/1467-9876.00065
- API-Football: https://www.api-football.com/documentation-v3
- Sportmonks: https://docs.sportmonks.com/v3
- Football-Data.org: https://docs.football-data.org/
- Historical CSV: https://football-data.co.uk/data
- StatsBomb open data: https://github.com/hudl/open-data
- UEFA rankings: https://www.uefa.com/nationalassociations/uefarankings/
- Candidate reference repositories from the preceding blueprint (verify existence, license, maintenance and quality before reuse): https://github.com/dank0i/football-forecast ; https://github.com/dennis20413/football-prediction-engine ; https://github.com/callumfm/dixon-coles ; https://github.com/yukunai/football-predictor ; https://github.com/xgabora/Club-Football-Match-Data

---

## Final status

This blueprint consolidates the prior 21-part discussion into an implementation-oriented Markdown specification. It does not represent a trained model, working website, validated API subscription, or verified forecast performance. Proposed technology, frequencies, model hyperparameters and infrastructure are defaults to review against actual data, licensing and budget. Earlier single-day forecast results are motivation for rigorous evaluation, not sufficient evidence for choosing model weights or accuracy targets.
