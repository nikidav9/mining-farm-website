# T13 mode 0 — BTC regime diagnostic

Frozen protocol: use BTC 30-day log-return path efficiency ER>=0.30 and recent 30-day realized volatility no higher than preceding 30 days. This is not BTC direction alignment, relative strength or parameter fitting. Daily bars closed by entry −4h only. Gate rejects original candidate but does not change original pick/scoring, lets later candidates through if available.

Each row below is sum of separately reset $100/30-day virtual accounts; it is not one continuous portfolio. Original GitHub T13 scan/pick mode 0 (ETH/SOL/DOGE), 4h scale with one-bar delay, matched risk/funding/fees/stop/exit replay from PR #5. All 33 windows, 990 historical days, 223 original trades; 2022 360 days freshly obtained, 2023 360 and 2026 270 previously archived. Exact parity with PR #7 control through all 12 2023 windows. Reference parity asserted for all 132 normal/stress/gate/control window runs.

| Period | Baseline normal/stress USDT | Gate normal/stress USDT | Gate stress trades | Stress positive windows (baseline/gate) |
|---|---:|---:|---:|---:|
| 2022, 12 windows | +0.3621 / −1.3381 | −0.9728 / −1.0796 | 5 | 3/1 |
| 2023, 12 windows | +2.8337 / +0.9739 | +1.7169 / +1.5623 | 7 | 6/4 |
| 2026 Mar–Nov, 9 windows | −2.3433 / −3.5799 | −1.4968 / −1.6682 | 8 | 2/0 |

Combined independent-window net: control +0.8525 / −3.9440; gate −0.7527 / −1.1856. The stress loss is reduced mostly because there are almost no transactions (20 vs 223). This is not a verified strategy. Gate is rejected in every period, and none can be selected after inspecting results. 2023 gate seven winners are not predictive; 2026 has only 2/8 winners. Lower modeled accounting DD is not proof of edge. 2022 original normal profit concentrated in one trade, stressed net without best −7.7146. Gate has no acceptable sample size.

Diagnostic cells (baseline executed trades only, stressed P&L):

| BTC prior regime | 2022 net / n | 2023 net / n | 2026 net / n |
|---|---:|---:|---:|
| orderly, cooling | −1.080 / 5 | +1.236 / 4 | −1.666 / 8 |
| orderly, accelerating | −2.086 / 7 | +0.931 / 23 | −0.825 / 18 |
| noisy, cooling | +4.436 / 36 | +0.321 / 30 | −0.490 / 30 |
| noisy, accelerating | −2.608 / 31 | −1.515 / 29 | −0.599 / 2 |

Noisy/accelerating net is negative in all three periods, but that diagnostic isn't a predeclared standalone veto and 2026 n=2. A future, preregistered independent study could explicitly test avoiding it. Do not auto-select after inspecting these results.

Data: BTC public UTC daily futures candles (1180 closed bars; SHA exact in results); 2022 public hourly futures and funding (26,232 hourly rows, including warm-up; ETH/DOGE 1080/1080 and SOL 1155 funding rows). All 2022 funding markPrice blanks were substituted with actual public mark-hour opening price, which approximates settlement; 2023 archived uses 910/1080 such proxies each. 2026 sources from prior archival official API data, exact checksums. All chronological data gaps checked. Current lots used historically, 1x, closed equity DD, stop-gap conservative; one original trade per 24 hours; no intrabar order book and not actual execution. Data periods were chosen before result, but 2023 and 2026 previously studied and are not pristine new strategy holdouts.

Run python -B -m unittest -v test_study.py from this folder. Clone GitHub repo at commit 847b52a5c23de79331fb0d9801957dc6009802f6 into repo/ for standalone, or copy study.py, test_study.py, download.py into research/t13_btc_regime/ of repo. Download fresh BTC daily and 2022 source through python -B download.py in empty work directory; deterministic archive metadata. For replay, use archived 2023 and 2026 exact hashes from results.json, with filenames passed explicitly:

    python -B study.py --btc btc_daily.json --year2022 market-2022.json.gz --year2023 /path/market-2023.json.gz --year2026a /path/march-june.json.gz --year2026b /path/lab2.json.gz --year2026c /path/lab1.json.gz --output new-results.json

results.json includes full trade-level ledgers (baseline and gate normal/stress), windows, fees and all diagnostic regimes; generated twice, exact byte parity. 4 unit tests (closed-only mutation, orderly/cooling, noisy/accelerating, gate/reference outcomes). No live changes and no GitHub writes.

Repository includes compact results-summary.json and summary.json; complete trade-level JSON and input histories are saved in the owner's research archive. The original executable replay regenerates full JSON.
