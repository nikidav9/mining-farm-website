# Spot 4h pullback hypothesis: result

Fixed pre-data protocol (SHA256 37a756d48b072db978cad80bc1b515e04d9ded5a2a3c1b0bfa9b58633ddee73e). BTCUSDT + ETHUSDT spot public Binance 4h, 4,581 complete bars/asset (9,162 total, including 201 warmup candles). 2022–2023, four separate half-year $400 simulation portfolios, 2 accounts of $200 each. No real trades, no API keys, no modification of existing Grok strategies. The rules are not an optimized trading recommendation.

| UTC window | Normal strategy | Stress | Normal matched buy & hold | Stress matched buy & hold |
|---|---:|---:|---:|---:|
| 2022 H1 | −17.48 | −18.14 | −53.36 | −53.37 |
| 2022 H2 | −13.23 | −16.41 | −2.48 | −2.56 |
| 2023 H1 | −17.48 | −17.92 | +60.40 | +60.26 |
| 2023 H2 | −17.60 | −20.22 | +23.35 | +23.25 |
| **Sum USDT** | **−65.79** | **−72.69** | **+27.91** | **+27.58** |

Cash benchmark = 0 P&L. Each window resets; sums aren't a single compounded portfolio. Normal 548 trades, gross +1.87, fees 45.11, slippage 22.56. Stress 506 trades, gross +10.14, fees 41.42, slippage 41.42 (different stopping times/sizing). Max per-account marked drawdown 5.42%/5.41%; stress P&L without best single trade −75.18. All four stress windows negative. **REJECT**. Predefined forward promotion criteria not met. No retuning on outcome. In particular, high turnover swallows small positive gross performance. A lower fee assumption does not establish an edge.

Research context — [Zaremba et al. (2021)](https://www.sciencedirect.com/science/article/pii/S1057521921002349) identify liquidity-sensitive reversal; largest liquid coins often show daily momentum instead. [Bianchi et al. (2022)](https://www.sciencedirect.com/science/article/pii/S0378426622001418) also report reversal concentrated in less active assets. Neither establishes this 4h signal. Study trades the pullback only in a medium-horizon uptrend; 2022–23 overlaps earlier daily research and 2023 overlaps previous T13 4h data, so not untouched prospective evidence.

Reproduce locally:
```sh
python3 -B -m unittest -v test_study.py
python3 -B study.py history.json.gz --output replay-new.json
```
Public data downloader (if needed):
```sh
python3 -B download.py --output fresh-history.json.gz
```
Five tests: oscillator, future-candle mutation, gap stop, queued exit/no current-candle entry, cost accounting/stress. Files include source data exact SHA and detailed trade ledger. No full quote-depth/queue or exact historical lot-size data, spot fee/slippage scenario, intra-bar max drawdown not known, fees/slippage modeled at trade prices. 5% closed-bar halt can exceed 5% through market gaps or exit costs.

Repository stores compact results-summary.json without per-trade ledger arrays. The complete reproduction archive is saved for the owner; run the public data downloader and study to get full details.
