# Spot hourly reversal research
Exploratory candidate for a more active bot. Public Binance spot history via data-api.binance.vision, 47,520 hourly rows (3,720 warm-up; 43,800 evaluation) validated across five symbols. Fixed protocol and continuous 400-USDT capital. No private endpoints or orders.

| Case | Net | Final | Trades | Wins | Hour-close drawdown | Best day | 10% days |
|---|---:|---:|---:|---:|---:|---:|---:|
| Normal | -10.85 | 389.15 | 19 | 6 | 3.32% | 0.525% | 0/365 |
| Stress | -16.36 | 383.64 | 19 | 3 | 4.47% | 0.450% | 0/365 |
| Cash | 0 | 400 | 0 | 0 | 0% | 0% | 0/365 |

Gross was negative before fees (normal -5.20). Stress excluding best trade -18.15. No evidence of target performance; reject without retuning on same history. Post-hoc descriptive check only: *even choosing the best full-day long among five assets with hindsight, full capital and no fees*, daily return >=10% on just 18/365 days; median best daily return 1.45%. This is not a tradable strategy or an upper bound for intraday trading, just context. Stable 10% daily would imply roughly 14.42x after 28 days; no guarantee can be justified.

The model uses historical hourly open/close quotes and simulated costs, no execution latency/partial fills or intrabar drawdown. Results and ledger are in the private archive, raw data not published to GitHub. Reproduce with `python3 study.py --fetch` in a clean directory or `python3 study.py --data public_data.json`. Source SHA 396cd907f65e04fa871fd3d04d902b5348acaf7648985e8f977df936ac08b2ec. Four offline tests cover next-bar execution, future signal mutation, missing data and cost stress. No changes to control or production.
