# Funding carry (research only)
A paired BTC/ETH spot-long and perpetual-short position seeks settled funding rather than directional prediction. The research uses history, not exchange execution. See [protocol](protocol.md), [code](carry_replay.py), [result](results.json).

731 consecutive days, 4,572 actual funding records including warmup, 3,052 daily spot/perp rows including warmup and end price. Initial portfolio 400 USDT. Cash = 400.

| Arm | 2024 P&L | 2025 P&L | Total net | Mark-to-market DD | Cycles | Collateral warning days |
|---|---:|---:|---:|---:|---:|---:|
| Weekly funding gate normal | +23.51 | +2.35 | +25.86 | 0.28% | 5 | 0 |
| Weekly funding gate stress | +21.92 | +1.36 | +23.28 | 0.54% | 5 | 0 |
| Always hedge normal, **invalid** | +29.99 | +14.95 | +44.94 | 0.17% | 2 | 55 |
| Always hedge stress, **invalid** | +29.51 | +14.14 | +43.65 | 0.36% | 2 | 56 |

The always-on numbers continue through hypothetical margin breach, therefore are accounting diagnostics, NOT attainable backtest returns. The gated arm remained above the simplified collateral threshold but still lacks intraday mark-price/execution/maintenance-tier validation. Removing the largest cycle algebraically (not a compounded counterfactual) gives +15.89 normal and +13.81 stress. Only five cycles, with 94% of stress net from 2024; the result is too concentrated for deployment. Stress daily signs +419 / −74 / flat 238, not independent wins. Fees include modeled execution and slippage; the model assumes matching quantities and no partial fills, delay, lot-size effects, account transfers, taxes, or venue failure. Opening basis is observed at execution, not known in advance; opening quote fill is an approximation; actual latency/spread can reduce returns. Drawdown is daily mark-to-market and not a liquidation guarantee. No realistic stable USD/day is established.

Public inputs fetched from documented Binance Spot public market data and USD-M futures klines/fundingRate endpoints, no credentials. Reproduce with `python3 carry_replay.py --fetch` (new directory only) or `python3 carry_replay.py --data public_data.json`. Input SHA256 e162951241b3c08659d3be0f030353eb5ccb07000014402003404c674d54a05b. Raw data not published to repository. Six offline unit tests: `python3 -m unittest -v test_carry_replay.py`. No production code, interface, or paper runner changes.

**Decision:** Keep research only. Investigate independent holdout, actual intraday margin and asynchronous two-leg execution before considering a separate paper pilot. 
