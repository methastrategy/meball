# meBall — Knowledge Registry (Lessons Learned & Invariants)

| Source | Revision | Result | Scope |
|---|---|---|---|
| OWASP W3C CORS Specification | `apps/api/main.py:f098c62` | Prohibit `allow_origins=["*"]` when `allow_credentials=True`. Disallow wildcards with credentials to adhere to browser security and prevent credential leakage; use explicit environment-driven origins. | API Security & CORS Policy |
| WSTG-INPVAL-01 / SSE Endpoint Audit | `apps/api/routers/fixtures.py:f098c62` | Internal event ingestion (`/live/broadcast`) requires `X-Internal-Secret` token verification to prevent unauthenticated match event spoofing across connected SSE clients. | Real-Time Live Streaming |
| Mathematical Calibration & Abstention | `football_engine/contracts/models.py:ed37710` | When `data_coverage_score < 0.50`, output explicit `ABSTAIN` with `probabilities=None` rather than fabricating synthetic probabilities or derivatives. | Quant Prediction Contracts |
| Dixon-Coles Matrix Normalization | `football_engine/models/prediction_derivation.py:ed37710` | Residual probability subtraction must allocate rounding deltas to dominant outcomes to avoid negative float validation crashes on near-zero away outcomes. | Probability Derivation |
| Point-in-Time Temporal Provenance | `football_engine/features/form.py:ed37710` | Filter future records (`observed_at > as_of_date`) prior to window slicing (`[:max_matches]`) to prevent future schedule entries from starving historical match observations. | Feature Engineering |
| In-Play Stoppage-Time Intensity | `football_engine/models/live_intensity.py:587241f` | In-play conditional intensity must monotonically decay past 90 minutes and terminate strictly at `(0.0, 0.0)` beyond maximum added time, avoiding infinite 1-minute loops or static floors. | Live Intensity Modeling |
