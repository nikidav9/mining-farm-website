"""Run after minutes.py with the same cache. Join by signal minute, asset and plan."""
import json
from pathlib import Path
from minutes import assets, candles, plans, origin

def limit(bars,t,k):
 _,_,_,_,target,stop,timeout=plans[k]
 price=bars[t][0]*.9995
 floor=price*(1-stop)
 goal=price*(1+target)
 if bars[t][2]>=price:return None
 for j in range(t,min(t+timeout,next(b for b in (43200,87840,131040,len(bars)) if b>t))):
  o,h,l,c,*_=bars[j]
  if o<=floor:return [j,price,o,'gap']
  if l<=floor:return [j,price,floor,'sl']
  if j>t and h>=goal:return [j,price,goal,'tp']
 return [j,price,c,'time']

if __name__=='__main__':
 data=json.loads(Path('docs/signals.json').read_text())
 assert assets==data['assets'] and data['origin']==origin
 out={}
 for i,s in enumerate(assets):
  bars=candles(s)
  for t,a,k,_,p,*rest in data['rows']:
   if i!=a:continue
   assert bars[t][0]==p
   out[f'{t}-{a}-{k}']=limit(bars,t,k)
 Path('docs/limits.json').write_text(json.dumps(out,separators=(',',':')))
