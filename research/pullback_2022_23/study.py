import argparse,gzip,hashlib,json,math,statistics
from dataclasses import dataclass
from pathlib import Path
from download import ASSETS,H,START,END,WARM,ms
FEE=.001
SLIP=.0005
STRESS_SLIP=.001
STOP=.02
ALLOC=min(.22,.005/(STOP+.004))
WINDOWS=[("2022-01-01","2022-07-01"),("2022-07-01","2023-01-01"),("2023-01-01","2023-07-01"),("2023-07-01","2024-01-01")]
@dataclass(frozen=True)
class Bar:
 t:int;o:float;h:float;l:float;c:float;v:float
def load(path):
 j=json.load(gzip.open(path,"rt"))
 if set(j)!=set(ASSETS):raise ValueError("assets")
 bars={k:[Bar(*a)for a in v]for k,v in j.items()}
 for s,rows in bars.items():
  if [b.t for b in rows]!=list(range(WARM,END,H)):raise ValueError("coverage "+s)
  for b in rows:
   if not all(map(math.isfinite,(b.o,b.h,b.l,b.c,b.v))) or not 0<b.l<=min(b.o,b.c)<=max(b.o,b.c)<=b.h or b.v<0:raise ValueError("OHLC")
 return bars
def oscillator(values):
 if len(values)!=3:raise ValueError("three closes")
 ds=[b-a for a,b in zip(values,values[1:])]
 u=sum(max(x,0) for x in ds);d=sum(max(-x,0) for x in ds)
 return 100*u/(u+d) if u+d else 50.
def features(rows):
 out=[]
 for i,b in enumerate(rows):
  if i<199:out.append((False,50.));continue
  rsi=oscillator([x.c for x in rows[i-2:i+1]])
  sma=statistics.mean(x.c for x in rows[i-199:i+1])
  out.append((b.c>sma and rsi<=10,rsi))
 return out
def rounded_qty(allocated,entry):return math.floor(allocated/entry*1e6)/1e6
def mark(cash,pos,raw,slip):
 if not pos:return cash
 return cash+pos["qty"]*raw*(1-slip)*(1-FEE)
def opening(balance,b,slip):
 raw=b.o;entry=raw*(1+slip);qty=rounded_qty(ALLOC*balance,entry)
 if qty*entry<10:return balance,None
 fee=qty*entry*FEE
 cash=balance-qty*entry-fee
 assert cash>=0
 return cash,dict(t=b.t,raw_entry=raw,entry=entry,qty=qty,stop=entry*(1-STOP),fee_in=fee,bars=0)
def closing(cash,p,raw,t,slip,why):
 exit_price=raw*(1-slip);qty=p["qty"];fee_out=qty*exit_price*FEE
 gross=qty*(raw-p["raw_entry"]);fees=p["fee_in"]+fee_out
 impact=qty*((p["entry"]-p["raw_entry"])+(raw-exit_price))
 net=gross-fees-impact
 cash+=qty*exit_price-fee_out
 return cash,dict(t=p["t"],exit_bar=t,reason=why,raw_entry=p["raw_entry"],entry=p["entry"],stop=p["stop"],qty=qty,raw_exit=raw,exit=exit_price,gross=gross,fee=fees,slip=impact,net=net,bars=p["bars"])
def replay(rows,start,end,slip,start_cash=200.,feat=None):
 feat=features(rows)if feat is None else feat
 a=next(i for i,b in enumerate(rows)if b.t==start);z=next((i for i,b in enumerate(rows)if b.t==end),len(rows))
 cash=peak=start_cash;dd=0.;trades=[];position=None;pending=False;halted=False
 def observe(equity):
  nonlocal peak,dd,halted,pending
  peak=max(peak,equity);dd=max(dd,1-equity/peak)
  if dd>=.05:
   halted=True
   if position:pending=True
 def liquidate(raw,b,why):
  nonlocal cash,position,pending
  cash,trade=closing(cash,position,raw,b.t,slip,why)
  trades.append(trade);position=None;pending=False;observe(cash)
 for i in range(a,z):
  b=rows[i];exited=False
  if position and (pending or b.o<=position["stop"]):
   liquidate(b.o,b,"gap_stop" if b.o<=position["stop"] else "halt" if halted else "oscillator")
   exited=True
  if not position and not halted and not exited and feat[i-1][0]:
   cash,position=opening(cash,b,slip)
  if position:
   position["bars"]+=1
   if b.l<=position["stop"]:
    liquidate(min(b.o,position["stop"]),b,"stop")
   elif position["bars"]>=6 or i==z-1:
    liquidate(b.c,b,"time" if position["bars"]>=6 else "end")
   elif feat[i][1]>=50:
    pending=True
  observe(mark(cash,position,b.c,slip))
 assert position is None
 total={k:sum(x[k]for x in trades)for k in ("gross","fee","slip","net")}
 assert math.isclose(cash-start_cash,total["net"],abs_tol=1e-8)
 return dict(**total,count=len(trades),wins=sum(x["net"]>0 for x in trades),dd=dd,best=max([0.]+[x["net"]for x in trades]),halted=halted,trades=trades)
def benchmark(rows,start,end,slip):
 r=[b for b in rows if start<=b.t<end]
 cash,p=opening(200.,r[0],slip)
 if not p:return 0.
 cash,_=closing(cash,p,r[-1].c,r[-1].t,slip,"benchmark")
 return cash-200
def run(path):
 bars=load(path);feat={s:features(v)for s,v in bars.items()};windows=[]
 for a,b in WINDOWS:
  w={"start":a,"end_exclusive":b,"arms":{}}
  for key,slip in (("normal",SLIP),("stress",STRESS_SLIP)):
   v={s:replay(rows,ms(a),ms(b),slip,feat=feat[s])for s,rows in bars.items()}
   totals={k:sum(r[k]for r in v.values()) for k in("net","gross","fee","slip","count","wins")}
   totals.update(dd=max(r["dd"]for r in v.values()),best=max(r["best"]for r in v.values()),benchmark=sum(benchmark(rows,ms(a),ms(b),slip)for rows in bars.values()))
   w["arms"][key]={"assets":v,"total":totals}
  windows.append(w)
 totals={}
 for key in ("normal","stress"):
  v=[w["arms"][key]["total"]for w in windows]
  totals[key]={k:sum(r[k]for r in v)for k in("net","gross","fee","slip","count","wins","benchmark")}
  totals[key].update(dd=max(r["dd"]for r in v),best=max(r["best"]for r in v),positive_windows=sum(r["net"]>0 for r in v))
  totals[key]["without_best"]=totals[key]["net"]-totals[key]["best"]
 a=totals["stress"]
 good=all(totals[k]["net"]>max(0,totals[k]["benchmark"])for k in totals) and a["positive_windows"]>=3 and a["count"]>30 and a["without_best"]>0
 return dict(source_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),rows={s:len(r)for s,r in bars.items()},windows=windows,totals=totals,eligible_forward=good)
if __name__=="__main__":
 p=argparse.ArgumentParser();p.add_argument("input",type=Path);p.add_argument("--output",type=Path,required=True);a=p.parse_args()
 result=run(a.input)
 with a.output.open("x")as f:json.dump(result,f,indent=1,allow_nan=False)
 print(json.dumps({"totals":result["totals"],"eligible_forward":result["eligible_forward"],"windows":[{"start":w["start"],**{k:r["total"]for k,r in w["arms"].items()}}for w in result["windows"]]},indent=1))
