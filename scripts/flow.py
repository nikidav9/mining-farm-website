"""Hourly public summaries. Persist a rolling 30 days through Pages and Actions cache."""
import concurrent.futures,json,math,subprocess,time
from pathlib import Path

assets='BTC ETH SOL BNB XRP DOGE ADA'.split()
path=Path('docs/flow.json')

def request(endpoint):
 for host in ['data-api.binance.vision','api.binance.com']:
  try:
   return json.loads(subprocess.check_output(['curl','-fsS','--max-time','7','https://'+host+'/api/v3/'+endpoint]))
  except (subprocess.SubprocessError,ValueError):pass
 raise RuntimeError('Unavailable')

def sample(symbol):
 d=request(f'depth?symbol={symbol}USDT&limit=100')
 ts=int(time.time()*1000)
 bids,asks=[[(float(p),float(q)) for p,q in d[key]] for key in ['bids','asks']]
 mid=(asks[0][0]+bids[0][0])/2
 assert 0<bids[0][0]<asks[0][0] and all(p>0 and q>0 for p,q in bids+asks)
 def vol(rows):return round(sum(p*q for p,q in rows if abs(p/mid-1)<=.001),2)
 rows=request(f'klines?symbol={symbol}USDT&interval=1m&limit=7')
 end=ts//60000*60000
 bars=[r for r in rows if r[0]<end][-5:]
 assert len(bars)==5 and all(r[0]==end-(5-i)*60000 for i,r in enumerate(bars))
 volume=sum(float(r[7]) for r in bars)
 buy=sum(float(r[10]) for r in bars)
 assert 0<=buy<=volume and volume>0
 return [ts,mid,(asks[0][0]-bids[0][0])/mid,vol(bids),vol(asks),round(buy,2),round(volume-buy,2)]

def collect():
 now=int(time.time()*1000)
 history={s:{} for s in assets}
 def merge(data):
  for s in assets:
   for row in data.get(s,[]):
    if len(row)==7 and all(type(v) in (int,float) and math.isfinite(v) and v>=0 for v in row) and now-30*86400000<row[0]<=now:
     history[s][row[0]]=row
 if path.exists():merge(json.loads(path.read_text()))
 try:
  merge(json.loads(subprocess.check_output(['curl','-fsS','--max-time','10',f'https://nikidav9.github.io/mining-farm-website/flow.json?t={now}'])))
 except (ValueError,subprocess.SubprocessError):pass
 with concurrent.futures.ThreadPoolExecutor(4) as pool:
  futures={s:pool.submit(sample,s) for s in assets}
  for s,f in futures.items():
   try:
    row=f.result()
    history[s][row[0]]=row
   except Exception as error:print('::warning::Skipped',s,repr(error))
 out={s:sorted(history[s].values()) for s in assets}
 print('Sample counts', {s:len(out[s]) for s in assets})
 if not any(out.values()):raise RuntimeError('No data')
 path.write_text(json.dumps(out,separators=(',',':'),allow_nan=False))
if __name__=='__main__':collect()
