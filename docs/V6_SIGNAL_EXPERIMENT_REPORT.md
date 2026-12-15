# meBall v6 signal experiment

The replay loaded 17,617 resolved fixtures across 8 leagues from 48 CSVs (2019-08-02 to 2025-05-25). Both teams had prior fixtures in 17,481 rows and 300 met the fatigue flag. Closing coverage included 11,076 same-line price observations and 6,529 line changes.

## Opening odds and rest differential

The M3 AH anchor uses 25% Dixon–Coles/Elo/form model weight and 75% de-vigged Pinnacle opening market weight. Each date is predicted before any same-date updates. Result features require a full intervening date because the source lacks final-whistle timestamps. Rest uses the latest strictly earlier fixture, clamped to 2–14 days. The penalty reduces the short-rest team's scoring rate when the rest differential is at least three days. Every opening variant uses the same OOS fixtures and stakes one unit on its highest-EV side.

| Variant | Forecasts | Bets | Log loss | Brier | FW/HW/P/HL/FL | Non-loss % | Flat ROI % | CLV % (n) |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| M3 AH anchored | 16681 | 16681 | 1.02406690 | 0.64102147 | 6522/1134/1103/1348/6574 | 52.50884240 | -2.97329297 | -0.05025417 (10497) |
| 2% penalty | 16681 | 16681 | 1.02407919 | 0.64103606 | 6520/1135/1103/1347/6576 | 52.50284755 | -2.99082789 | -0.05273020 (10497) |
| 4% penalty | 16681 | 16681 | 1.02413032 | 0.64107898 | 6517/1134/1103/1348/6579 | 52.47886817 | -3.03024399 | -0.05117090 (10497) |
| 6% penalty | 16681 | 16681 | 1.02414367 | 0.64109262 | 6516/1135/1103/1347/6580 | 52.47886817 | -3.03626881 | -0.05055798 (10497) |

Earlier seasons select the lowest-log-loss variant among strict dual-metric improvements. The confirmation season begins in July 2024. Selected penalty: 2. Rest admission: FAIL.

| Variant | Forecasts | Bets | Log loss | Brier | FW/HW/P/HL/FL | Non-loss % | Flat ROI % | CLV % (n) |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| 0 | 2912 | 2912 | 1.03653216 | 0.64920323 | 1109/227/189/229/1158 | 52.36950549 | -4.18080357 | -0.52026737 (1799) |
| 2 | 2912 | 2912 | 1.03662884 | 0.64928798 | 1107/227/189/229/1160 | 52.30082418 | -4.31438874 | -0.52144844 (1799) |
| 4 | 2912 | 2912 | 1.03681755 | 0.64943643 | 1107/226/189/230/1160 | 52.26648352 | -4.34787088 | -0.51887822 (1799) |
| 6 | 2912 | 2912 | 1.03678711 | 0.64942574 | 1107/226/189/230/1160 | 52.26648352 | -4.34443681 | -0.51905092 (1799) |

## Closing odds and market steam

Steam uses the same-line home implied-probability move or the signed move in the home handicap. The closing baseline and both filters forecast the same fixtures using closing odds. Aligned-only bets with the move, while avoid-reverse also allows neutral quotes. Returns use closing prices. CLV requires an independent later quote, which is unavailable for the closing cohort. The CSVs have no timestamp to verify when a closing quote was executable. The filters leave forecast probabilities identical and therefore cannot lower log loss.

| Variant | Forecasts | Bets | Log loss | Brier | FW/HW/P/HL/FL | Non-loss % | Flat ROI % | CLV % (n) |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| baseline | 16677 | 16677 | 1.02267859 | 0.64071973 | 6523/1140/1091/1291/6632 | 52.49145530 | -2.63290760 | — (0) |
| aligned_only | 16677 | 7537 | 1.02267859 | 0.64071973 | 2967/493/487/622/2968 | 52.36831631 | -2.78094733 | — (0) |
| avoid_reverse | 16677 | 8008 | 1.02267859 | 0.64071973 | 3154/519/510/661/3164 | 52.23526474 | -2.90734266 | — (0) |

Non-loss includes full wins, half wins and pushes. Log loss and multiclass Brier score use the selected side's full five-outcome distribution. Opening CLV is captured price divided by same-line closing price minus one. JSON includes full-precision scores and per-season tables.

## Live scoring decision

Rest differential: diagnostic only. Market steam: diagnostic only.
