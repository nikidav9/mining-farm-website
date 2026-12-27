"""Generate public replay health metadata. No account, journal or credential access."""
import json
import math
import os
import time
from pathlib import Path

COINS = set("BTC ETH BNB SOL XRP ADA".split())
TREND_COINS = COINS | {"DOGE"}
FOUR_H = 14400
MAX_DATA_AGE = 600  # refresh stages are sequential; this is not a live quote SLA
NAMES = ("market", "trend", "radar")

def require(condition):
    if not condition:
        raise ValueError("invalid snapshot")

def num(x):
    require(type(x) in (int, float) and math.isfinite(x))
    return x

def timestamp(x, now):
    x = num(x)
    require(0 < x <= now + 60)
    return x

def positive(x):
    require(num(x) > 0)

def market(obj, now):
    q = obj["q"]
    require(set(q) == COINS)
    times = []
    for row in q.values():
        positive(row["price"])
        num(row["change"])
        times.append(timestamp(row["ts"], now))
    scan = obj["scan"]
    require(len(scan) == len(COINS) and {r["s"] for r in scan} == COINS)
    for row in scan:
        require(len(row["states"]) == 3 and all(type(v) is int and v in (-1, 0, 1) for v in row["states"]))
        require(num(row["vol"]) >= 0)
        t = timestamp(row["time"], now)
        # A 15-minute candle can legitimately predate the snapshot by 15 minutes.
        require(min(times) - t <= 1800 and t - max(times) <= 60)
    return min(times), None

def trend(obj, now):
    t = timestamp(num(obj["seen"]) / 1000, now)
    end = timestamp(num(obj["end"]) / 1000, now)
    require(end == int(t // FOUR_H) * FOUR_H)
    rows = obj["markets"]
    require(len(rows) == len(TREND_COINS) and {r[0] for r in rows} == TREND_COINS)
    for row in rows:
        require(len(row) == 6)
        for i in (1, 2, 4):
            positive(row[i])
        for i in (3, 5):
            num(row[i])
    if end > num(obj["start"]) / 1000:
        require(all(isinstance(obj[k], dict) for k in ("result", "t2", "t3")))
    return t, end

def radar(obj, now):
    require(isinstance(obj, list) and len(obj) >= 20)
    require(len({r[0] for r in obj}) == len(obj))
    times = []
    for row in obj:
        require(len(row) == 7 and isinstance(row[0], str) and row[0].isalnum())
        for i in (1, 2, 3, 4):
            positive(row[i])
        require(row[2] <= row[3])
        num(row[5])
        times.append(timestamp(num(row[6]) / 1000, now))
    return min(times), None

def inspect(root, name, filename, check, outcome, now):
    outcome = outcome if outcome in ("success", "failure", "cancelled", "skipped") else "unknown"
    entry = {"name": name, "outcome": outcome, "data_at": None, "bar_end": None}
    try:
        data_at, bar_end = check(json.loads((root / filename).read_text()), now)
        entry.update(data_at=int(data_at), bar_end=bar_end)
    except (OSError, ValueError, TypeError, KeyError, IndexError, AttributeError, OverflowError):
        return dict(entry, status="invalid")
    if now - data_at > MAX_DATA_AGE:
        return dict(entry, status="stale")
    # A fresh file alone must not masquerade as a successful current refresh.
    return dict(entry, status="current" if outcome == "success" else "unconfirmed")

def report(root, now, outcomes, run_id="", run_attempt=""):
    data = [
        inspect(root, "market", "market.json", market, outcomes.get("market"), now),
        inspect(root, "trend", "trend-forward.json", trend, outcomes.get("trend"), now),
        inspect(root, "radar", "radar.json", radar, outcomes.get("radar"), now),
    ]
    return {"schema": 1, "generated_at": int(now), "run_id": run_id if run_id.isdecimal() else "",
            "run_attempt": run_attempt if run_attempt.isdecimal() else "",
            "scope": "public_replay_only", "components": data,
            "status": "current" if all(row["status"] == "current" for row in data) else "degraded"}

if __name__ == "__main__":
    root = Path("docs")
    obj = report(root, time.time(), {k: os.environ.get(k.upper() + "_OUTCOME") for k in NAMES},
                 os.environ.get("GITHUB_RUN_ID", ""), os.environ.get("GITHUB_RUN_ATTEMPT", ""))
    tmp = root / ".public-health.tmp"
    tmp.write_text(json.dumps(obj, allow_nan=False, separators=(",", ":")) + "\n")
    tmp.replace(root / "public-health.json")
    print("Public replay health:", obj["status"])
