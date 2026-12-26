"""Replay only completed post-freeze candles. No account or trading endpoints."""
import time, json
from pathlib import Path
from trend_data import assets,epoch,step,load
from trend import report,phase

def update(now):
 start=epoch('2026-12-27')
 end=now//step*step
 origin=min(start,end)-180*step
 data=load(origin,end)
 assert all(len(data[s])==(end-origin)//step for s in assets)
 params=json.loads(Path("docs/t2.json").read_text())["params"]
 assert params==[30,24,180]
 t2=report(data,origin,start,end,False,params=params) if end>start else None
 result=report(data,origin,start,end,False) if end>start else None
 t3=report(data,origin,start,end,False,adaptive=True) if end>start else None
 snapshots=[]
 for s,bars in data.items():
  price=bars[-1][3]
  ceiling=max(r[1] for r in bars[-61:-1])
  fast=max(r[1] for r in bars[-params[0]-1:-1])
  snapshots.append([s,price,ceiling,price/ceiling-1,fast,price/fast-1])
 btc=data['BTC']
 return dict(start=start,end=end,seen=now,above=btc[-1][3]>sum(r[3] for r in btc[-180:])/180,markets=snapshots,result=result,t2=t2,t3=t3,regime=phase(btc,len(btc)))
if __name__=='__main__':
 obj=update(int(time.time()*1000))
 Path('docs/trend-forward.json').write_text(json.dumps(obj,separators=(',',':'),allow_nan=False))
 print('T1, T2 and T3 updated',obj['end'],len(obj['markets']))
