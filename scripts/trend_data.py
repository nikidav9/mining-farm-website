import datetime as dt, concurrent.futures, json,subprocess,sys,math
from pathlib import Path
assets='BTC ETH BNB SOL XRP ADA DOGE'.split()
step=14400000
def epoch(s):return int(dt.datetime.fromisoformat(s).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
def fetch(s,start,end):
 rows=[]
 while start<end:
  url=f'https://data-api.binance.vision/api/v3/klines?symbol={s}USDT&interval=4h&startTime={start}&endTime={end-1}&limit=1000'
  part=json.loads(subprocess.check_output(['curl','--max-time','15','-fsS','--retry','2',url]))
  if not part:raise ValueError((s,start))
  for r in part:
   if r[0]!=start or not start<=r[6]<start+step:raise ValueError((s,start,r[0]))
   o,h,l,c=map(float,r[1:5])
   if not (0<l<=min(o,c)<=max(o,c)<=h and math.isfinite(h)):raise ValueError(s)
   rows.append([o,h,l,c])
   start+=step
 return rows
def load(start,end):
 with concurrent.futures.ThreadPoolExecutor(4) as pool:
  return dict(zip(assets,pool.map(lambda s:fetch(s,start,end),assets)))
if __name__=='__main__':
 start=epoch('2020-11-01')
 end=epoch('2026-12-01')
 data=load(start,end)
 Path(sys.argv[1]).write_text(json.dumps(data,separators=(',',':')))
