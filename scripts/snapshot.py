"""Public market information only. Does not read any portfolio or credentials."""
import json,time,subprocess,concurrent.futures,sys,os
from pathlib import Path
coins=['BTC','ETH','BNB','SOL','XRP','ADA']
def api(path):
 for host in ('data-api.binance.vision','api.binance.com'):
  try:
   result=json.loads(subprocess.check_output(['curl','-fsS','--max-time','12','https://'+host+'/api/v3/'+path]))
   if isinstance(result,list) and result:return result
  except Exception:pass
 raise RuntimeError('Market data unavailable')
def get(item):
 s,k=item;n,interval,span=[(24,'15m',900000),(96,'1h',3600000)][k]
 data=api(f'klines?symbol={s}USDT&interval={interval}&limit={n+1}')
 end=int(time.time()*1000)//span*span
 rows=[r for r in data if r[0]<end][-n:]
 assert len(rows)==n and all(r[0]==end-(n-i)*span for i,r in enumerate(rows))
 return rows
def direction(rows):
 a=[float(x[4]) for x in rows]
 m=sum(a[-8:])/8;v=sum(a[-21:])/21
 return 1 if a[-1]>m>v else -1 if a[-1]<m<v else 0
def snapshot():
 with concurrent.futures.ThreadPoolExecutor(4) as pool:
  bars=list(pool.map(get,[(s,k) for s in coins for k in range(2)]))
 scan=[]
 for i,s in enumerate(coins):
  m,h=bars[i*2:i*2+2]
  scan.append(dict(s=s,time=m[-1][6]/1000,states=[direction(m),direction(h),direction([r for r in h if (r[0]+3600000)%14400000==0])],vol=20*float(m[-1][7])/sum(float(r[7]) for r in m[-21:-1])))
 q={}
 for r in api('ticker/24hr?symbols=%5B'+','.join('%22'+s+'USDT%22' for s in coins)+'%5D'):
  s=r['symbol'][:-4]
  assert -10<time.time()-r['closeTime']/1000<90
  q[s]=dict(price=float(r['lastPrice']),change=float(r['priceChangePercent']),ts=r['closeTime']/1000)
 assert set(q)==set(coins)
 return dict(q=q,scan=scan)
if __name__=='__main__':
 data=snapshot()
 Path('docs/market.json').write_text(json.dumps(data,allow_nan=False))
