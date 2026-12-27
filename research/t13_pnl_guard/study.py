"""Frozen conditional replay of public T13 Long ledger. No network or trading."""
from __future__ import annotations
import argparse, csv, hashlib, json, math, statistics
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/"t13_long"
HASHES={"trades.csv":"5af9bc3529fae8bb4a7b74f73549b51ba1d7951b0acc40184564d4f88a627e84",
        "lots.json":"62c2c3c5d6adf93fd44ce7c7a94e3179e0345b2ddd10aff084eb1421a20324e4"}
N=40
WINDOWS=(("2025-03-01","2025-06-01"),("2025-06-01","2025-09-01"),("2025-09-01","2026-03-01"))
def hour(date, h=0):
    return int(datetime.fromisoformat(date).replace(tzinfo=timezone.utc).timestamp()//3600)+int(h)
@dataclass(frozen=True)
class Trade:
    t:int; symbol:str; qty:float; entry:float; gross:float; fee:float; slip:float; funding:float; equity:float
    def net_per_unit(self,stress):
        return (self.gross-self.fee-self.slip*(2 if stress else 1)-self.funding)/self.qty
    def stress_yield(self):
        return self.net_per_unit(True)/self.entry
def load():
    for f,digest in HASHES.items():
        if hashlib.sha256((ROOT/f).read_bytes()).hexdigest()!=digest:raise ValueError("changed source "+f)
    lots=json.loads((ROOT/"lots.json").read_text())
    book={i:[] for i in range(4)}
    with (ROOT/"trades.csv").open() as f:
        for x in csv.DictReader(f):
            mode=int(x["mode"]); t=hour(x["day"],x["hour"])
            vals=[float(x[k]) for k in ("qty","entry","gross","commission","slip","funding","equity")]
            z=Trade(t,x["symbol"],*vals)
            if not all(map(math.isfinite,vals)) or min(z.qty,z.entry,z.equity)<=0 or min(z.fee,z.slip)<0:raise ValueError("invalid trade")
            if z.symbol not in lots or (book[mode] and t<book[mode][-1].t+1):raise ValueError("invalid ordering")
            book[mode].append(z)
    return book,lots
def accepted(history):
    return len(history)==N and statistics.mean(history)-statistics.stdev(history)/math.sqrt(N)>0
def decisions(trades):
    history=deque(maxlen=N)
    for row in trades:
        # all previous rows completed no later than this entry; the current outcome is appended afterwards
        yield row,accepted(history)
        history.append(row.stress_yield())
def size(cash,row,lots):
    step,minimum,amount,_=lots[row.symbol]; q=math.floor(.22*cash/row.entry/step+1e-10)*step
    return q if q>=minimum and q*row.entry>=amount else 0.
def replay(trades,lots,begin,end,gated,stress,halt=True,parity=False):
    cash=peak=100.;dd=0.; gross=fee=slip=funding=0.; pnls=[]; filtered=small=0; halted=False
    for row,allow in decisions(trades):
        if row.t>=end:break
        if row.t<begin or halted:continue
        if gated and not allow:filtered+=1;continue
        q=size(cash,row,lots)
        if not q:small+=1;continue
        mult=q/row.qty
        g=row.gross*mult; f=row.fee*mult; s=row.slip*mult*(2 if stress else 1); r=row.funding*mult
        net=g-f-s-r; cash+=net; gross+=g;fee+=f;slip+=s;funding+=r;pnls.append(net)
        if parity and (not math.isclose(q,row.qty,rel_tol=1e-10,abs_tol=1e-10) or not math.isclose(cash,row.equity,abs_tol=1e-8,rel_tol=0)):
            raise ValueError("ledger parity mismatch")
        peak=max(peak,cash);dd=max(dd,1-cash/peak)
        halted=halt and dd>=.05
    assert math.isclose(cash-100,gross-fee-slip-funding,abs_tol=1e-8)
    return dict(net=cash-100,gross=gross,fees=fee,slip=slip,funding=funding,dd=dd,count=len(pnls),wins=sum(x>0 for x in pnls),
                filtered=filtered,below_min=small,halted=halted,best=max(pnls,default=0.))
def run():
    book,lots=load()
    parity={}
    for mode,rows in book.items():
        parity[mode]=replay(rows,lots,-10**20,10**20,False,False,halt=False,parity=True)
        assert parity[mode]["count"]==len(rows)
    result=[]
    for a,b in WINDOWS:
        entry={"start":a,"end_exclusive":b,"arms":{}}
        for gated in (False,True):
            for stress in (False,True):
                key=("guard" if gated else "baseline")+("_stress" if stress else "_normal")
                rows=[replay(book[m],lots,hour(a),hour(b),gated,stress) for m in range(4)]
                totals={k:sum(r[k] for r in rows) for k in ("net","gross","fees","slip","funding","count","wins","filtered","below_min")}
                totals["max_mode_dd"]=max(r["dd"] for r in rows)
                totals["net_less_best"]=totals["net"]-max(0.,*(r["best"] for r in rows))
                entry["arms"][key]={"modes":rows,"total":totals}
        result.append(entry)
    pass_each=all(w["arms"]["guard_"+cost]["total"]["net"]>max(0.,w["arms"]["baseline_"+cost]["total"]["net"]) for w in result for cost in ("normal","stress"))
    final=result[-1]["arms"]["guard_stress"]["total"]
    return {"source_hashes":HASHES,"input_count":sum(map(len,book.values())),"parity":parity,"windows":result,
            "eligible_forward":pass_each and final["count"]>=30 and final["net_less_best"]>0}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--output",type=Path,required=True);a=p.parse_args()
    result=run()
    with a.output.open("x") as out:json.dump(result,out,indent=2,allow_nan=False)
    print(json.dumps({"input_count":result["input_count"],"eligible_forward":result["eligible_forward"],
        "totals":[{"start":w["start"],**{k:v["total"] for k,v in w["arms"].items()}} for w in result["windows"]]},indent=2))
