# meBall — Backtesting & Evaluation Framework

## 1. Principles of Rigorous Sports Forecasting Evaluation

1. **Strict Chronological Ordering**: Time-series cross-validation only. Training data must strictly precede validation data, which strictly precedes test periods. Random $k$-fold cross validation is strictly forbidden due to temporal auto-correlation and regime leakage.
2. **Zero Information Leakage**:
   - Model parameters, Elo ratings, and form features must only use events with `effective_from < fixture.kickoff_time`.
   - Post-match metrics (realized shot xG, final possession, post-match injury confirmations) must NEVER leak into pre-match feature vectors.
   - Closing market lines must never be used in `FOOTBALL_ONLY` prediction tracks.
3. **Abstention Accounting**: Matches where the model abstained (`IS_ABSTAIN = True`) must be recorded and evaluated in a separate cohort, measuring coverage penalty alongside selective accuracy.

---

## 2. Quantitative Evaluation Metrics

### 2.1 Multiclass Brier Score ($BS$)
For $N$ matches and 3 mutually exclusive outcomes $c \in \{\text{Home}, \text{Draw}, \text{Away}\}$:

$$BS = \frac{1}{N} \sum_{i=1}^N \sum_{c=1}^3 (p_{ic} - y_{ic})^2$$

Where $y_{ic} \in \{0, 1\}$ is the one-hot indicator of realized outcome. Lower is better. A naive $1/3$ uniform predictor yields $BS \approx 0.6667$. Professional football benchmarks achieve $BS \approx 0.54 - 0.58$.

### 2.2 Ranked Probability Score ($RPS$)
Because football outcomes have an inherent ordinal structure (Home Win $>$ Draw $>$ Away Win in terms of goal difference):

$$RPS = \frac{1}{N} \sum_{i=1}^N \frac{1}{2} \left[ (p_{i,\text{Home}} - y_{i,\text{Home}})^2 + ((p_{i,\text{Home}} + p_{i,\text{Draw}}) - (y_{i,\text{Home}} + y_{i,\text{Draw}}))^2 \right]$$

### 2.3 Multiclass Log Loss ($LL$)

$$LL = -\frac{1}{N} \sum_{i=1}^N \sum_{c=1}^3 y_{ic} \log(p_{ic} + \epsilon)$$

### 2.4 Expected Calibration Error ($ECE$)
Measures whether predicted probabilities correspond to empirical observed frequencies. Binned into $M$ probability buckets (e.g., $M=10$):

$$ECE = \sum_{m=1}^M \frac{|B_m|}{N} |\text{acc}(B_m) - \text{conf}(B_m)|$$

---

## 3. Walk-Forward Backtesting Protocol

```text
Season 2022-2023: Historical Burn-In (Baseline Elo & Dixon-Coles parameters)
Season 2023-2024: Train Window (Feature weights & ensemble tuning)
Season 2024-2025: Validation & Probability Calibration (Temperature scaling)
Season 2025-2026: Untouched Out-Of-Sample Test Horizon
```

A challenger model can only replace the champion model if:
1. Out-of-sample $BS_{\text{challenger}} < BS_{\text{champion}} - 0.005$ on identical test set ($p < 0.05$).
2. $ECE_{\text{challenger}} \le 0.035$.
3. Coverage across target tier-1 leagues $\ge 98\%$.
