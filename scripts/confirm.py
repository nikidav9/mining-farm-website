"""Build one-minute delayed entries. Usage: python scripts/confirm.py CACHE_DIR"""
from minutes import assets, candles, plans, outcome
from pathlib import Path
import json

def delayed(bars,r):
 t,i,k=r[:3]
 if t+1 in (43200,87840,131040,len(bars)):return None
 window,_,_,_,goal,stop,timeout=plans[k]
 level=max(x[1] for x in bars[t-1-window:t-1])
 # Classify the hour preceding the breakout, excluding both signal and confirmation.
 prior=bars[t-61:t-1]
 span=max(x[1] for x in prior)-min(x[2] for x in prior)
 trend=(prior[-1][3]-prior[0][0])/span if span else 0
 _,_,_,close,v,b=bars[t]
 stage=0 if close<=level else 1 if v<=0 or b<.55*v else 2
 mode=1 if trend>=.35 else -1 if trend<=-.35 else 0
 end,price,why=outcome(bars,t+1,goal,stop,timeout)
 return [t+1,i,k,end,bars[t+1][0],price,why,r[7],r[8],stage,mode]

if __name__=='__main__':
 data=json.loads(Path('docs/signals.json').read_text())
 assert assets==data['assets']
 out=[]
 for i,s in enumerate(assets):
  bars=candles(s)
  for r in data['rows']:
   if r[1]!=i:continue
   assert bars[r[0]][0]==r[4]
   row=delayed(bars,r)
   if row:out.append(row)
 out.sort(key=lambda x:(x[0],-x[7],x[1]))
 Path('docs/confirm.json').write_text(json.dumps(out,separators=(',',':')))
