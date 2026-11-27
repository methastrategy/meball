# meBall — Quantitative Model Catalog & Mathematical Specifications

## 1. Overview of Model Taxonomy

| Model ID | Designator | Primary Formulation | Primary Role |
|---|---|---|---|
| **M0** | Naive Baseline | Historical empirical outcome frequencies | Minimum baseline to beat |
| **M1** | Dynamic Elo | Logistic rating system with venue & goal-difference scaling | Long-term relative team strength |
| **M2** | League Strength | Cross-league hierarchical regularization | Inter-league competition adjustments |
| **M3** | Attack / Defense Intensity | Log-linear Poisson parameters $\lambda_H, \lambda_A$ | Core scoring rate estimation |
| **M4** | Dixon-Coles Bivariate Poisson | Low-score correction factor $\tau_{x,y}(\lambda_H, \lambda_A, \rho)$ | Accurate joint score distribution & correlation |
| **M5** | Squad & Player Impact | Minutes-weighted per-90 replacement degradation | Lineup confirmation sensitivity |
| **M6** | Tactical Matchup | Quantitative pressing (PPDA), rest, and style matrices | Matchup-specific non-linear deltas |
| **M7** | Gradient Boosted Trees | LightGBM / CatBoost on point-in-time features | Non-linear interaction exploration |
| **M9** | Quant Ensemble | Convex combination of validated probabilities | Risk reduction & variance shrinkage |
| **M10** | Live Conditional Intensity | Time-sliced Poisson process with state conditioning | Real-time in-play updates |
| **M11** | Multiclass Calibration | Dirichlet / temperature scaling & isotonic regression | Statistical reliability & alignment |

---

## 2. Mathematical Formulations

### 2.1 M1: Dynamic Elo Rating

The expected outcome score for the home team $H$ facing away team $A$:

$$E_H = \frac{1}{1 + 10^{(R_A - R_H - H_{adv}) / 400}}$$

$$E_A = 1 - E_H$$

Where $H_{adv} \approx 65-80$ Elo points reflects home advantage.

The rating update after a realized match:

$$R_{H, new} = R_{H, old} + K \cdot G \cdot (S_H - E_H)$$

$$R_{A, new} = R_{A, old} + K \cdot G \cdot (S_A - E_A)$$

Where:
- $S_H \in \{1.0 \text{ (win)}, 0.5 \text{ (draw)}, 0.0 \text{ (loss)}\}$
- $K \approx 20-32$ base sensitivity factor
- $G$ is the goal difference multiplier to account for margin of victory without linear distortion:

$$G = \begin{cases} 
1 & \text{if } |\Delta \text{goals}| \le 1 \\
1.5 & \text{if } |\Delta \text{goals}| = 2 \\
\frac{11 + |\Delta \text{goals}|}{8} & \text{if } |\Delta \text{goals}| \ge 3
\end{cases}$$

### 2.2 M4: Dixon & Coles (1997) Bivariate Poisson Formulation

For home team scoring $x$ goals and away team scoring $y$ goals with expected intensities $\lambda_H$ and $\lambda_A$:

$$P(X=x, Y=y) = \tau_{x,y}(\lambda_H, \lambda_A, \rho) \cdot \frac{e^{-\lambda_H} \lambda_H^x}{x!} \cdot \frac{e^{-\lambda_A} \lambda_A^y}{y!}$$

Where the low-score correlation adjustment factor $\tau_{x,y}$ is defined as:

$$\tau_{x,y}(\lambda_H, \lambda_A, \rho) = \begin{cases}
1 - \lambda_H \lambda_A \rho & \text{if } x=0, y=0 \\
1 + \lambda_H \rho & \text{if } x=0, y=1 \\
1 + \lambda_A \rho & \text{if } x=1, y=0 \\
1 - \rho & \text{if } x=1, y=1 \\
1 & \text{otherwise}
\end{cases}$$

Parameter constraints:
- $\lambda_H > 0, \lambda_A > 0$
- To guarantee non-negativity $P(x,y) \ge 0$:

$$\max\left(-\frac{1}{\lambda_H}, -\frac{1}{\lambda_A}\right) \le \rho \le \min\left(1, \frac{1}{\lambda_H \lambda_A}\right)$$

### 2.3 Derivative Market Calculation from Score Matrix

Given the normalized discrete probability matrix $M_{x,y} = P(X=x, Y=y)$ over grid $x, y \in \{0, 1, \dots, N\}$ (with $N \ge 7$ ensuring residual omitted mass $< 10^{-4}$):

- **1X2 Probabilities**:
  $$P(\text{Home Win}) = \sum_{x > y} M_{x,y}$$
  $$P(\text{Draw}) = \sum_{x = y} M_{x,y}$$
  $$P(\text{Away Win}) = \sum_{x < y} M_{x,y}$$

- **Over / Under $K$ Goals**:
  $$P(\text{Over } K) = \sum_{x + y > K} M_{x,y}, \quad P(\text{Under } K) = \sum_{x + y < K} M_{x,y}$$

- **Both Teams To Score (BTTS)**:
  $$P(\text{BTTS Yes}) = \sum_{x \ge 1} \sum_{y \ge 1} M_{x,y}$$
  $$P(\text{BTTS No}) = 1 - P(\text{BTTS Yes})$$

- **Clean Sheet**:
  $$P(\text{Home Clean Sheet}) = \sum_{x} M_{x, 0}$$
  $$P(\text{Away Clean Sheet}) = \sum_{y} M_{0, y}$$

---

## 3. Opponent-Adjusted Form Residuals

Given match $i$ played $t_i$ days ago, with actual outcome score $S_i$ and pre-match expectation $E_i$:

$$r_i = S_i - E_i$$

The opponent-adjusted form score with half-life $h$ (default 45 days) is:

$$\text{Form} = \frac{\sum_i 2^{-t_i/h} \cdot r_i}{\sum_i 2^{-t_i/h}}$$

This guarantees that drawing against Real Madrid ($E=0.20 \implies r = +0.30$) adds positive form, whereas an unconvincing 1-0 win against a bottom-table club when $E=0.90 \implies r = +0.10$ provides much less reward.
