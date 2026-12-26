import concurrent.futures,json,sys,subprocess,math,time
from pathlib import Path
from trend_data import assets,epoch,step
start=epoch('2022-12-01')
end=epoch('2026-12-01')
def api(path):
 time.sleep(.12)
 return json.loads(subprocess.check_output(['curl','-fsS','--retry','2','--max-time','25','https://fapi.binance.com/fapi/v1/'+path]))
def collect(s):
 data={}
 for kind in ['klines','markPriceKlines','fundingRate']:
  out=[]
  t=start
  while t<end:
   rate=kind=='fundingRate'
   query=f'{kind}?symbol={s}USDT&startTime={t}&endTime={end-1}&limit=1000'+('' if rate else '&interval=4h')
   rows=api(query)
   if not rows and rate:break
   if not rows:raise ValueError((s,kind,t))
   for r in rows:
    if rate:
     assert t<=r['fundingTime']<end
     out.append([r['fundingTime'],float(r['fundingRate']),float(r['markPrice'] or 0)])
     t=r['fundingTime']+1
    else:
     assert r[0]==t,(s,kind,t,r[0])
     o,h,l,c=map(float,r[1:5])
     assert 0<l<=min(o,c)<=max(o,c)<=h and math.isfinite(h)
     out.append([o,h,l,c])
     t+=step
  data[kind]=out
 print(s,len(data['klines']),len(out),flush=True)
 return data
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(3) as pool:
  data=dict(zip(assets,pool.map(collect,assets)))
 Path(sys.argv[1]).write_text(json.dumps(data,separators=(',',':')))
