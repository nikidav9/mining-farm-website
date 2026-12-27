"""Download only public quote turnover; cross-check candles against T3 history."""
import json,sys,concurrent.futures,hashlib
from pathlib import Path
from margin_data import start,end,step,api,assets
def volume(s,existing):
 t=start;v=[]
 while t<end:
  rows=api(f'klines?symbol={s}USDT&interval=4h&startTime={t}&endTime={end-1}&limit=1000')
  if not rows:raise ValueError(s)
  for r in rows:
   assert r[0]==t and list(map(float,r[1:5]))==existing[len(v)] and float(r[7])>=0
   v.append(float(r[7]));t+=step
 return v
if __name__=='__main__':
 data=json.loads(Path(sys.argv[1]).read_bytes())
 with concurrent.futures.ThreadPoolExecutor(3) as pool:
  out=dict(zip(assets,pool.map(lambda s:volume(s,data[s]['klines']),assets)))
 Path(sys.argv[2]).write_text(json.dumps(out,separators=(',',':')))
