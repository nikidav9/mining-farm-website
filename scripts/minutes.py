"""From repo root: python3 scripts/minutes.py CACHE_DIR. Daily boundaries UTC."""
import sys, subprocess, io, zipfile, csv, json
from pathlib import Path
cache=Path(sys.argv[1]);cache.mkdir(exist_ok=True,parents=True)
assets=['BTC','ETH','SOL','BNB','XRP','DOGE','ADA']
origin=1788220800
# window, volume multiple, taker fraction, minimum 5m return, target, stop, minutes
plans=[(20,1.8,.60,.0015,.005,.003,10),(30,2.2,.62,.003,.01,.005,30),(60,3,.65,.006,.02,.009,60)]
def candles(name):
 bars=[]
 for m in ['09','10','11']+[f'12-{d:02d}' for d in range(1,24)]:
  file=cache/f'{name}USDT-2026-{m}.zip'
  if not file.exists():
   freq='daily' if '-' in m else 'monthly'
   url=f'https://data.binance.vision/data/spot/{freq}/klines/{name}USDT/1m/{name}USDT-1m-2026-{m}.zip'
   subprocess.run(['curl','-fsSL','--retry','2',url,'-o',str(file)],check=True)
  z=zipfile.ZipFile(file)
  for r in csv.reader(io.TextIOWrapper(z.open(z.namelist()[0]))):
   assert int(r[0])==(origin+len(bars)*60)*1000000,(name,m,len(bars))
   o,h,l,c,v,b=map(float,[*r[1:5],r[7],r[10]])
   assert 0<l<=min(o,c)<=max(o,c)<=h and 0<=b<=v
   bars.append((o,h,l,c,v,b))
 assert len(bars)==114*1440
 return bars
def outcome(bars,t,target,stop,timeout,bounds=None):
 entry=bars[t][0];floor=entry*(1-stop);goal=entry*(1+target)
 for j in range(t,min(t+timeout,next(b for b in (bounds or [43200,87840,131040,len(bars)]) if b>t))):
  o,h,l,c,*_=bars[j]
  if o<=floor:return j,o,'gap'
  if o>=goal:return j,goal,'tp'
  if l<=floor:return j,floor,'sl'
  if h>=goal:return j,goal,'tp'
 return j,c,'time'
def signals(bars,i,bounds=None):
 events=[]
 for t in range(61,len(bars)):
  o,h,l,c,v,b=bars[t-1]
  if v<10000 or b<.60*v or c<bars[t-6][3]*1.0015 or c<=bars[t-16][3]:continue
  prior=sum(x[4] for x in bars[t-21:t-1])/20
  if prior<=0:continue
  for k,(window,mult,pressure,mom,target,stop,timeout) in enumerate(plans):
   if v<prior*mult or b<v*pressure or c<bars[t-6][3]*(1+mom):continue
   if c<=max(x[1] for x in bars[t-1-window:t-1]):continue
   end,price,why=outcome(bars,t,target,stop,timeout,bounds)
   events.append([t,i,k,end,bars[t][0],round(price,10),why,round(v/prior,3),round(b/v,4)])
 return events
if __name__=='__main__':
 allrows=[]
 for i,s in enumerate(assets):
  bars=candles(s);rows=signals(bars,i);print(s,len(rows));allrows+=rows
 Path('docs/signals.json').write_text(json.dumps(dict(assets=assets,origin=origin,plans=plans,rows=sorted(allrows,key=lambda x:(x[0],-x[7],x[1]))),separators=(',',':')))
