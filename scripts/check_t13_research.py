"""Offline regression gate for committed T13 evidence. Never fetch market data.

Validates internal accounting and decision gates independently of study.py;
rebuilds the one study whose input ledger is checked into the repository.
Full candle-cache replays remain a separate, owner-controlled verification.
Legacy reset-window totals are not continuous chronological equity: future
studies must report both, with their own predeclared validation here.
"""
import copy
from datetime import datetime, timedelta
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
RESEARCH = ROOT / "research"
KEYS = ("net", "gross", "fees", "slip", "funding", "count", "wins")
GUARD_DATES = ("2025-03-01", "2025-06-01", "2025-09-01", "2026-03-01")
SPECS = {
    "t13_pnl_guard": ("baseline", "guard", 3, 4, None, None),
    "t13_exit_study": ("base", "trail", 6, 4, "2026-06-02", 4),
    "t13_relative_strength": ("base", "relative", 9, 4, "2026-03-04", 6),
    "t13_flow_2023": ("base", "flow", 12, 1, "2023-01-01", 8),
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def finite_number(n):
    return type(n) in (int, float) and math.isfinite(n)


def close(a, b, label):
    require(finite_number(a) and finite_number(b) and
            math.isclose(a, b, rel_tol=1e-10, abs_tol=1e-8), label)


def unique_pairs(pairs):
    out = {}
    for k, v in pairs:
        require(k not in out, f"duplicate JSON key {k}")
        out[k] = v
    return out


def load(path):
    return json.loads(path.read_text(), object_pairs_hook=unique_pairs)


def source_digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sha256_string(s):
    return isinstance(s, str) and len(s) == 64 and set(s) <= set("0123456789abcdef")


def validate_row(row, stress, label):
    for key in (*KEYS, "dd", "best"):
        require(finite_number(row[key]), f"{label}: {key} invalid")
    for key in ("count", "wins"):
        require(type(row[key]) is int and row[key] >= 0, f"{label}: {key} invalid")
    require(0 <= row["wins"] <= row["count"], f"{label}: win count")
    require(row["fees"] >= 0 and row["slip"] >= 0 and 0 <= row["dd"] <= 1
            and ("filtered" in row or row["best"] >= 0), f"{label}: cost/risk bounds")
    close(row["net"], row["gross"] - row["fees"] - row["slip"] - row["funding"],
          f"{label}: P&L identity")
    close(row["slip"], row["fees"] * (2 if stress else 1), f"{label}: stress cost")
    require((row["best"] > 0) == (row["wins"] > 0), f"{label}: best trade")
    require(row["net"] <= row["best"] * row["count"] + 1e-8, f"{label}: trade bounds")
    if row["count"] == 0:
        for key in (*KEYS, "dd", "best"):
            close(row[key], 0, f"{label}: no trades but nonzero {key}")
    if "counts" in row:
        require(all(type(v) is int and v >= 0 for v in row["counts"].values())
                and sum(row["counts"].values()) == row["count"], f"{label}: trade reasons")


def validate_summary(actual, rows, keys, label):
    for key in keys:
        close(actual[key], sum(r[key] for r in rows), f"{label}: aggregate {key}")


def validate_study(name, report):
    base, candidate, n, modes, first, min_positive = SPECS[name]
    guard = name == "t13_pnl_guard"
    arms = {tag + "_" + cost for tag in (base, candidate) for cost in ("normal", "stress")}
    windows = report["windows"]
    require(len(windows) == n, f"{name}: windows")
    summaries = {k: [] for k in arms}
    for i, w in enumerate(windows):
        if guard:
            require((w["start"], w["end_exclusive"]) == GUARD_DATES[i:i+2], "guard dates")
        else:
            a = datetime.fromisoformat(first + "T00:00:00+00:00") + timedelta(days=30*i)
            require((w["start"], w["end"]) ==
                    (a.isoformat(), (a+timedelta(days=30)).isoformat()), f"{name}: dates")
        require(set(w["arms"]) == arms, f"{name}: arms")
        for key, arm in w["arms"].items():
            label = f"{name}/{i}/{key}"
            if modes == 1:
                rows, total = [arm], arm
            else:
                rows, total = arm["modes"], arm["total"]
            require(len(rows) == modes, f"{label}: mode count")
            for row in rows:
                validate_row(row, key.endswith("_stress"), label)
            best = max(0., *(r["best"] for r in rows)) if guard else max(r["best"] for r in rows)
            dd = max(r["dd"] for r in rows)
            validate_summary(total, rows, KEYS, label)
            if guard:
                validate_summary(total, rows, ("filtered", "below_min"), label)
                close(total["max_mode_dd"], dd, f"{label}: drawdown")
                close(total["net_less_best"], total["net"] - best, f"{label}: exclude best")
                for row in rows:
                    require(row["halted"] is (row["dd"] >= .05), f"{label}: halt flag")
            else:
                close(total["dd"], dd, f"{label}: drawdown")
                close(total["best"], best, f"{label}: best")
            summaries[key].append(total)
            if not guard:
                signals = w.get("signals", {})
                counts = w["eligible"] if candidate == "relative" and key.startswith(candidate) else signals
                if modes == 1:
                    require(total["count"] <= counts[key.split("_")[0]], f"{label}: signal count")
                else:
                    for j, row in enumerate(rows):
                        require(row["count"] <= counts[str(j)], f"{label}: signal count")
                    if "eligible" in w:
                        require(all(w["eligible"][str(j)] <= signals[str(j)] for j in range(modes)),
                                f"{label}: eligible > signals")

    if guard:
        require(report["input_count"] == 7784 and set(report["parity"]) == {"0", "1", "2", "3"},
                "guard: ledger coverage")
        require(sum(r["count"] for r in report["parity"].values()) == report["input_count"],
                "guard: parity count")
        for row in report["parity"].values():
            validate_row(row, False, "guard: ledger parity")
        require(set(report["source_hashes"]) == {"trades.csv","lots.json"}, "guard: source set")
        for f, d in report["source_hashes"].items():
            require(source_digest(RESEARCH / "t13_long" / f) == d, f"guard: source hash {f}")
        final = summaries["guard_stress"][-1]
        good = (all(w["arms"][f"guard_{cost}"]["total"]["net"] >
                    max(0, w["arms"][f"baseline_{cost}"]["total"]["net"])
                    for w in windows for cost in ("normal", "stress"))
                and final["count"] >= 30 and final["net_less_best"] > 0)
    else:
        digests = report["data_sha"]
        if isinstance(digests, str):
            digests = [digests]
        require(len(digests) == {"trail":2,"relative":3,"flow":1}[candidate]
                and all(sha256_string(d) for d in digests), f"{name}: input fingerprints")
        totals = report["totals"]
        require(set(totals) == arms, f"{name}: total arms")
        for key, rows in summaries.items():
            t = totals[key]
            keys = tuple(k for k in KEYS if k != "wins" or name != "t13_exit_study")
            validate_summary(t, rows, keys, name + "/" + key)
            close(t["dd"], max(r["dd"] for r in rows), f"{name}: drawdown")
            close(t["best"], max(r["best"] for r in rows), f"{name}: best trade")
            require(t["positive_windows"] == sum(r["net"] > 0 for r in rows),
                    f"{name}: positive window count")
        s = totals[candidate+"_stress"]
        good = (all(totals[candidate+"_"+c]["net"] > max(0, totals[base+"_"+c]["net"])
                    for c in ("normal","stress"))
                and s["positive_windows"] >= min_positive and s["count"] >= 30
                and s["net"] - s["best"] > 0 and s["dd"] <= totals[base+"_stress"]["dd"])
        if candidate == "flow":
            require(report["data_rows"] == dict.fromkeys(("ETH","SOL","DOGE"), 8744),
                    "flow: 2023 data coverage")
    # Strict bool, not truthy strings or integer 1.
    require(report["eligible_forward"] is good, f"{name}: incorrect prospective-paper decision")


def validate_parity(reports):
    r, e = reports["t13_relative_strength"], reports["t13_exit_study"]
    require(r["baseline_parity"] is True and r["data_sha"][1:] == e["data_sha"],
            "shared data parity")
    for a, b in zip(r["windows"][3:], e["windows"]):
        require(a["start"] == b["start"] and a["end"] == b["end"], "shared date parity")
        for k in ("base_normal", "base_stress"):
            require(a["arms"][k] == b["arms"][k], "shared baseline parity")


# In each child, install an audit hook before importing repo code. This is a
# regression tripwire (not a security sandbox): disallow networking and child
# processes so the offline test job cannot accidentally download full history.
BOOTSTRAP = """
import runpy, sys, unittest
from pathlib import Path
def no_external(event, args):
    if event.startswith('socket.') or event in (
        'subprocess.Popen','os.system','os.exec','os.posix_spawn','os.fork','os.forkpty'):
        raise RuntimeError('offline checks forbid ' + event)
sys.addaudithook(no_external)
action, name, *args = sys.argv[1:]
path = Path(name).resolve()
if action == 'test':
    suite = unittest.defaultTestLoader.discover(str(path), pattern='test_*.py')
    if not suite.countTestCases():
        raise RuntimeError('no tests discovered: ' + name)
    sys.exit(not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful())
sys.path.insert(0, str(path.parent))
sys.argv = [str(path), *args]
runpy.run_path(str(path), run_name='__main__')
"""


def offline(action, path, *args):
    print(f"Offline {action}: {path.relative_to(ROOT)}", flush=True)
    subprocess.run([sys.executable, "-I", "-B", "-c", BOOTSTRAP,
                    action, str(path), *map(str,args)], cwd=ROOT, check=True, timeout=90)


def validate_continuity(reports):
    audit = load(RESEARCH/"t13_qa_continuity"/"results.json")
    for name, report in reports.items():
        arms = set(report["windows"][0]["arms"])
        require(set(audit[name]) == arms, f"continuity {name}: arms")
        for key in arms:
            block = audit[name][key]
            reset, continuous = block["period_reset"], block["continuous"]
            rows = [w["arms"][key].get("total", w["arms"][key]) for w in report["windows"]]
            validate_summary(reset, rows, ("net","gross","fees","slip","funding","count"), name+"/"+key+"/reset")
            validate_summary(continuous, block["continuous_modes"], ("net","gross","fees","slip","funding","count"), name+"/"+key+"/continuous")
            for mode in ("period_reset","continuous"):
                row=block[mode]
                close(row["net"],row["gross"]-row["fees"]-row["slip"]-row["funding"],name+"/"+key+"/"+mode)
            close(continuous["max_account_realized_dd"],max(r["dd"] for r in block["continuous_modes"]),name+"/"+key+"/continuous DD")
    print("Continuous-account audit arithmetic and reset parity OK", flush=True)

def validator_negative_controls(reports):
    name = "t13_flow_2023"
    for change in (
        lambda r: r.update(eligible_forward=True),
        lambda r: r["windows"][0]["arms"]["flow_normal"].update(net=1),
        lambda r: r["totals"]["flow_stress"].update(count=1),
        lambda r: r["windows"].reverse(),
    ):
        bad = copy.deepcopy(reports[name])
        change(bad)
        try:
            validate_study(name, bad)
        except ValueError:
            continue
        raise ValueError("validator negative control accepted corrupt evidence")


def validate_funding_carry():
    report = load(RESEARCH / "funding_carry_2024_25" / "results.json")
    require(report["days"] == 731 and report["eligible_forward"] is False,
            "carry: exploratory only; fixed continuous period")
    require(sha256_string(report["data_sha256"]), "carry: data fingerprint")
    require(report["funding_counts"] == {"BTCUSDT":2286, "ETHUSDT":2286},
            "carry: funding coverage")
    arms = report["results"]
    require(set(arms) == {"gated_normal","gated_stress","always_normal","always_stress"},
            "carry: all arms")
    for key, row in arms.items():
        label = "carry/" + key
        require(row["pos_days"] + row["neg_days"] + row["flat_days"] == 731, label + ": day count")
        require(0 <= row["max_drawdown"] < 1 and row["fees"] >= 0, label + ": bounds")
        require(set(x["asset"] for x in row["symbols"]) == {"BTCUSDT","ETHUSDT"}, label + ": assets")
        close(row["pnl"], row["final"] - 400, label + ": starting capital")
        close(row["pnl"], row["pnl_2024"] + row["pnl_2025"], label + ": continuous annual slices")
        close(row["pnl"], row["funding"] + row["basis"] - row["fees"], label + ": costs")
        cycles = [v for s in row["symbols"] for v in s["cycles"]]
        require(len(cycles) == row["closed_cycles"] == row["entries"], label + ": cycle count")
        close(sum(cycles), row["pnl"], label + ": cycle net")
        close(max(cycles), row["best_cycle"], label + ": best cycle")
        close(row["pnl"]-row["best_cycle"], row["pnl_without_best_cycle"], label + ": concentration")
        for s in row["symbols"]:
            close(s["final"]-200, s["funding"]+s["basis"]-s["fees"], label + ": sleeve accounting")
            require(s["entries"] == s["exits"] == len(s["cycles"]), label + ": sleeve closed")
        require(row["margin_breach_days"] == 0 if key.startswith("gated") else row["margin_breach_days"] > 0,
                label + ": distinguish margin warning")
    require(arms["gated_stress"]["closed_cycles"] < 30,
            "carry: limited cycle count, historical research only")
    print("Funding carry accounting and margin-warning validation OK", flush=True)


def validate_spot_reversal():
    r = load(RESEARCH / "spot_reversal_2025" / "results.json")
    require(r["days"] == 365 and r["eligible_forward"] is False, "reversal: frozen period and research only")
    require(sha256_string(r["data_sha256"]), "reversal: input hash")
    require(r["rows"] == dict.fromkeys(("BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","DOGEUSDT"),9504),
            "reversal: complete data coverage")
    arms = r["arms"]
    require(set(arms) == {"normal","stress"}, "reversal: both cost arms")
    for name, a in arms.items():
        label = "reversal/" + name
        close(a["final"]-400, a["pnl"], label + ": equity")
        close(a["gross"]-a["fees"], a["pnl"], label + ": net")
        close(a["pnl"]-a["best_trade"], a["pnl_without_best_trade"], label + ": concentration")
        require(a["positive_days"]+a["negative_days"]+a["flat_days"]==365, label + ": days")
        require(0<=a["wins"]<=a["trades"] and a["fees"]>=0 and 0<=a["max_hour_close_drawdown"]<1,
                label + ": bounds")
        require(a["target_days"]==0 and a["best_day"]<.1, label + ": no 10% days")
    s = arms["stress"]
    require(r["passes_exploratory_screen"] is (s["trades"]>=30 and s["pnl"]>0 and s["pnl_without_best_trade"]>0),
            "reversal: screening")
    require(arms["normal"]["trades"]==s["trades"] and s["final"]<=arms["normal"]["final"],
            "reversal: same decisions, cost stress")
    print("Spot reversal continuous accounting and target-day check OK", flush=True)


def main():
    validate_spot_reversal()
    validate_funding_carry()
    reports = {name:load(RESEARCH/name/"results.json") for name in SPECS}
    for name, report in reports.items():
        validate_study(name, report)
        print(f"Evidence OK: {name}; eligible_forward={report['eligible_forward']}",flush=True)
    validate_parity(reports)
    validate_continuity(reports)
    validator_negative_controls(reports)
    print("Shared baseline parity and 4 negative controls OK",flush=True)
    for script in ("check_t13.py", "check_t13_long.py"):
        offline("run", ROOT/"scripts"/script)

    # Separate processes are required: every suite defines its own module named
    # study (and some download.py). One discovery at the research root is unsafe.
    suites = sorted(p for p in RESEARCH.iterdir() if p.is_dir() and any(p.glob("test_*.py")))
    require(set(SPECS) <= {p.name for p in suites}, "missing established test suite")
    for path in suites:
        offline("test", path)

    # The ledger-only study is fully reproducible using checked-in artifacts.
    # Compare against the published result (not merely two fresh runs).
    with tempfile.TemporaryDirectory(prefix="t13-guard-") as d:
        fresh = Path(d)/"guard.json"
        offline("run", RESEARCH/"t13_pnl_guard"/"study.py", "--output", fresh)
        require(load(fresh) == reports["t13_pnl_guard"], "guard published replay differs")
    print("Guard published replay matches; 3 candle-cache replays not run in CI.",flush=True)
    print("Reset-window totals are not continuous chronological P&L.",flush=True)


if __name__ == "__main__":
    main()
