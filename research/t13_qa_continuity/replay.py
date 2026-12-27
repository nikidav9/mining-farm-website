"""Audit the existing T13 research as one continuous paper account.

No new strategy, no network, no real orders. Historical input files must match
the exact published hashes. Existing monthly reports remain unchanged.
"""
import argparse
import gzip
import hashlib
import importlib.util
import json
import sys
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
def module(name, path, add_path=False):
    if add_path:
        sys.path.insert(0, str(path.parent))
    try:
        spec = importlib.util.spec_from_file_location(name, path)
        obj = importlib.util.module_from_spec(spec)
        sys.modules[name] = obj
        spec.loader.exec_module(obj)
    finally:
        if add_path:
            sys.path.pop(0)
    return obj

exit_study = module("qa_exit_study", ROOT/"t13_exit_study"/"study.py")
relative_study = module("qa_relative_study", ROOT/"t13_relative_strength"/"study.py")
flow_study = module("qa_flow_study", ROOT/"t13_flow_2023"/"study.py", add_path=True)
guard_study = module("qa_guard_study", ROOT/"t13_pnl_guard"/"study.py")
H, D = exit_study.H, exit_study.D
FLOW_HASH = "4e7b02439df645d2ab2d20f4de5cafb4e3f32a3cc6b6b227a9068602d5957a77"

def assert_hash(path, expected):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != expected:
        raise ValueError(f"source changed: {path.name}")

def merge_series(*parts):
    out = {}
    for part in parts:
        for s, rows in part.items():
            dst = out.setdefault(s, {})
            for t, row in rows.items():
                if t in dst and dst[t] != row:
                    raise ValueError(f"overlap mismatch: {s},{t}")
                dst[t] = row
    return out

def trace_replay(engine, seq, bars, funds, end, trail, stress):
    filled = []
    original = engine.execute
    def record(rows, f, t, side, expiry, use_trail):
        result = original(rows, f, t, side, expiry, use_trail)
        filled.append(t)
        return result
    with patch.object(engine, "execute", record):
        result = engine.replay(seq, bars, funds, end, trail, stress)
    if len(filled) != result["count"]:
        raise ValueError("entry trace mismatch")
    return result, filled

def cooldown_violations(entries):
    return sum(v-u < 24*H for u,v in zip(entries, entries[1:]))

def totals(rows):
    keys = ("net","count","gross","fees","slip","funding")
    return {**{k: sum(row[k] for row in rows) for k in keys},
            "max_account_realized_dd": max(row["dd"] for row in rows)}

def compare_positions(engine, candidates, bars, funds, start, end, trail, stress):
    continuous, reset, traces = [], [], []
    for seq in candidates:
        r, entry_trace = trace_replay(engine, seq, bars, funds, end, trail, stress)
        assert not cooldown_violations(entry_trace)
        continuous.append(r)
        entries = []
        for a in range(start, end, 30*D):
            b = min(end, a+30*D)
            r, trace = trace_replay(engine, [v for v in seq if a <= v[0] < b], bars, funds, b, trail, stress)
            reset.append(r)
            entries.extend(trace)
        traces.append(entries)
    return {"continuous": totals(continuous), "period_reset":totals(reset),
            "continuous_modes": continuous,
            "period_reset_cooldown_violations":sum(cooldown_violations(e) for e in traces)}

def verify_reset(result, published):
    for key in result.keys():
        for metric in ("net","count","gross","fees","slip","funding"):
            got = result[key]["period_reset"][metric]
            expected = published["totals"][key][metric]
            if abs(got-expected)>1e-8:
                raise ValueError(f"published segmented baseline changed: {key}.{metric} {got} != {expected}")

def run(flow_path, march_path, june_path, aug_path):
    assert_hash(flow_path, FLOW_HASH)
    raw, funds = flow_study.load(flow_path)
    bars = {s:{t:v[:5] for t,v in d.items()} for s,d in raw.items()}
    base, flow = flow_study.choose(raw,flow_study.START,flow_study.END)
    f = {}
    for name, seq in (("base",base),("flow",flow)):
        for stress in (False,True):
            key = name+"_stress" if stress else name+"_normal"
            f[key] = compare_positions(flow_study.x,[seq],bars,funds,flow_study.START,flow_study.END,False,stress)
    verify_reset(f,json.loads((ROOT/"t13_flow_2023"/"results.json").read_text()))

    ranges = []
    for p,(a,b),digest in zip((march_path,june_path,aug_path),relative_study.DATES,relative_study.HASHES):
        a,b = exit_study.ms(a),exit_study.ms(b)
        bars,funds = exit_study.load(p,a,b,digest)
        btc = {int(t):r for t,r in json.load(gzip.open(p,"rt"))["bars"]["BTC"].items()}
        ranges.append((a,b,bars,funds,{"BTC":btc}))
    a,end = ranges[1][0],ranges[-1][1]
    bars = merge_series(*(r[2] for r in ranges[1:]))
    funds = merge_series(*(r[3] for r in ranges[1:]))
    seq = exit_study.candidates(bars,a,end)
    ex = {}
    for name,trail in (("base",False),("trail",True)):
        for stress in (False,True):
            key = name+"_stress" if stress else name+"_normal"
            ex[key]=compare_positions(exit_study,list(seq.values()),bars,funds,a,end,trail,stress)
    verify_reset(ex,json.loads((ROOT/"t13_exit_study"/"results.json").read_text()))

    a,end = ranges[0][0],ranges[-1][1]
    bars = merge_series(*(r[2] for r in ranges))
    funds = merge_series(*(r[3] for r in ranges))
    btc = merge_series(*(r[4] for r in ranges))["BTC"]
    seq = exit_study.candidates(bars,a,end)
    filtered = {m:[z for z in v if relative_study.pass_gate(z,bars,btc)] for m,v in seq.items()}
    rel = {}
    for name,work in (("base",seq),("relative",filtered)):
        for stress in (False,True):
            key = name+"_stress" if stress else name+"_normal"
            rel[key]=compare_positions(exit_study,list(work.values()),bars,funds,a,end,False,stress)
    verify_reset(rel,json.loads((ROOT/"t13_relative_strength"/"results.json").read_text()))

    book,lots = guard_study.load()
    a,b=guard_study.hour(guard_study.WINDOWS[0][0]),guard_study.hour(guard_study.WINDOWS[-1][1])
    prior=json.loads((ROOT/"t13_pnl_guard"/"results.json").read_text())
    guard={}
    for gated in (False,True):
        for stress in (False,True):
            name=("guard" if gated else "baseline")+("_stress" if stress else "_normal")
            modes=[guard_study.replay(v,lots,a,b,gated,stress) for v in book.values()]
            resets=[r for w in prior["windows"] for r in w["arms"][name]["modes"]]
            guard[name]={"continuous":totals(modes),"period_reset":totals(resets),"continuous_modes":modes}
    return {"guard_source_hashes":guard_study.HASHES,"source_hashes":{"2023":FLOW_HASH,**{a+"_"+b:d for (a,b),d in zip(relative_study.DATES,relative_study.HASHES)}},
            "t13_flow_2023":f,"t13_exit_study":ex,"t13_relative_strength":rel,"t13_pnl_guard":guard,
            "limitations":["Monthly resets reintroduce cash and halted accounts, reset cooldown and can truncate holding intervals.",
              "Drawdown is maximum account realized drawdown, not mark-to-market or combined portfolio drawdown.",
              "The four historical modes are correlated; aggregate P&L sums distinct $100 accounts, not one account.",
              "Guard replay uses executed ledger only (conditional), not all historically eligible signals.",
              "The data have been examined; this is an audit, not untouched holdout or live readiness."]}
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--flow-2023", type=Path, required=True)
    p.add_argument("--march-june", type=Path, required=True)
    p.add_argument("--june-aug", type=Path, required=True)
    p.add_argument("--aug-nov", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    a=p.parse_args()
    result=run(a.flow_2023,a.march_june,a.june_aug,a.aug_nov)
    with a.output.open("x") as f: json.dump(result,f,indent=2,allow_nan=False)
