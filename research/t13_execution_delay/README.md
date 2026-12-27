# T13 latency audit: decision time and transaction costs

The original T13 uses the previous completed 4h signal bar with an additional full 4h delay. We test a single alternative (one-minute lag after signal is observable) against the same one-minute lag after the original delay, with real public Binance Futures minute candles. No real or live orders. Nothing is deployed. Detailed frozen protocol: PROTOCOL.md.

Data requirements: original public T13 source (GitHub nikidav9/mining-farm-website; scripts/t13.py SHA256 be8ca0010c6f70d13d92ba4ddf46c5faf3a819a8e93a9e9a387bf3df8ee61dfc at commit 663ad1965a19bbc05b54d9f02c16142359911777; underlying public files T13 flow 2023 archive and previous historical Lab II/I caches). study.py verifies exact SHA256s of the three hourly source archives, extracts three symbols, and only then makes bounded public requests. The 2026 hourly data contain funding settlement rates/marks; 2023 historical blank marks use existing validated hour-open proxies as the prior source documents. Cache minute files are raw market data and independently verified by contiguous minute timestamps and reproduction of nine hourly aggregates. Binance market-data schema: https://github.com/binance/binance-public-data.

From this folder:
```sh
python -B -m unittest -v test_study.py
python -B study.py --repo /path/to/unchanged/GitHub-checkout --hourly /path/to/2023.json.gz /path/to/lab2.json.gz /path/to/lab1.json.gz --cache cache --output results.json
python -B study.py --repo /path/to/unchanged/GitHub-checkout --hourly /path/to/2023.json.gz /path/to/lab2.json.gz /path/to/lab1.json.gz --cache cache --cache-only --output repeat.json
cmp results.json repeat.json
python -B cost_bounds.py results.json
```

Limitations: no actual fill or spread guarantee; OHLC is executed-market data, not bid/ask. A 1min candle open with fixed fee/slippage is a hypothetical market fill. Prices and intraminute funding/stop sequencing can diverge in actual execution; the conservative boundary and gap rules do not guarantee realized loss caps. Fixed current lot filters need not match 2023 historical exchange precision; this matches previous study. The twelve 30-day portfolios restart independently, and date ranges have been used in earlier analysis; no unseen strategy holdout. Independent daily diagnostic uses fixed $100 sizing for each first daily opportunity and is not a compounded portfolio. No parameter selection after seeing results. If either regime fails the frozen pass criteria, do not activate as a new paper strategy based on this test.

## Final results

117/117 windows, 63,180 1m public candles, no missing rows and hourly OHLC+volume parity. Same 84 completed trades per arm across 12 independently reset $100 portfolios.

| Era | Fast 1min normal / stress | Original delay 4h+1min normal / stress |
|---|---:|---:|
| 2023 first 180d | −0.2297 / −1.2935 | +2.9328 / +1.8738 |
| 2026 Jun–Nov 180d | −1.3023 / −2.0505 | −0.3137 / −1.0591 |
| Pooled independent windows | −1.5321 / −3.3440 | +2.6191 / +0.8147 |

Fast entry is worse in both eras, including paired first-day diagnostic. The 2023 delay result does not transfer to 2026 and pooled stress net is smaller than the best individual trade. Do not remove the original delay or deploy as a new strategy. Fixed 2026 trade-set arithmetic: at taker 5bp/side, delayed entry requires slippage ≤2.90bp/side to break even; fast entry cannot break even even with zero slippage. This is a cost-headroom check, not an alternate execution replay. Seven tests passed; full cache-only replay identical. Repository includes compact results-summary.json and cost_bounds.json; the full JSON and market caches are in the owner's reproduction archive, and the commands above regenerate full results. Figures are historical reset sums, not continuous account P&L.
