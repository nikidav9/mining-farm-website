"""Sensitivity check: one entry per hour. Same signal parameters in bars."""
from t6 import *
from margin_data import api
import concurrent.futures
def history(s,cache):
 out={'klines':[],'markPriceKlines':[]};vol=[]
 for name in out:
  for t in range(source,end,1000*3600000):
   file=cache/f'{name}-{s}-{t}.json'
   if not file.exists():
    a=api(f'{name}?symbol={s}USDT&interval=1h&limit=1000&startTime={t}&endTime={end-1}')
    assert len(a)==min(1000,(end-t)//3600000)
    file.write_text(json.dumps(a))
   for r in json.loads(file.read_bytes()):
    assert r[0]==source+len(out[name])*3600000 and r[6]==r[0]+3599999
    o,h,l,c=map(float,r[1:5])
    assert 0<l<=min(o,c)<=max(o,c)<=h
    out[name].append([o,h,l,c])
    if name=='klines':vol.append(float(r[7]))
 return out,vol
if __name__=='__main__':
 cache=Path(sys.argv[1]);cache.mkdir(exist_ok=True)
 with concurrent.futures.ThreadPoolExecutor(4) as pool:
  result=dict(zip(assets,pool.map(lambda s:history(s,cache),assets)))
 data={s:a[0] for s,a in result.items()}
 v={s:a[1] for s,a in result.items()}
 bar=3600000
 first=(start-source)//bar
 last=(end-source)//bar
 signals={i:candidates(data,v,i) for i in range(first,last)}
 actual=run(data,signals,first,last,bar=bar)
 stress=run(data,signals,first,last,.0004,bar=bar)
 months=[];days=[]
 for i in range(first,last,24):
  key=day(source+i*bar)
  ideal=math.prod(1+.25*max(data[s]['klines'][j][1]/data[s]['klines'][j][2]-1 for s in assets) for j in range(i,i+24))
  raw=100*(ideal-1)
  if raw>=50:
   t=source+i*bar
   factors=[1.]*24
   for s in assets:
    minutes=[]
    for offset in (0,720):
     a=t+offset*60000
     file=cache/f'fine-{s}-{a}.json'
     if not file.exists():
      batch=api(f'klines?symbol={s}USDT&interval=1m&startTime={a}&endTime={a+720*60000-1}&limit=720')
      assert len(batch)==720
      file.write_text(json.dumps(batch))
     minutes.extend(json.loads(file.read_text()))
    assert len(minutes)==1440 and all(r[0]==t+idx*60000 for idx,r in enumerate(minutes))
    for j in range(24):
     points=[(float(r[2]),float(r[3])) for r in minutes[j*60:j*60+60]]
     assert (max(h for h,l in points),min(l for h,l in points))==tuple(data[s]['klines'][i+j][1:3])
     factors[j]=max(factors[j],1+.25*bound(points))
   ideal=math.prod(factors)
   print(key,raw,100*(ideal-1),flush=True)
  days.append([key,100*(ideal-1),raw])
  if not key.endswith('-01'):continue
  j=i+24
  while j<last and day(source+j*bar)[:7]==key[:7]:j+=24
  r=run(data,signals,i,j,bar=bar)
  months.append([key[:7],r['balance'],r['dd'],len(r['trades'])])
 result=dict(base=actual,stress=stress['balance'],months=months,days=days)
 print('upper',sum(v>=50 for d,v,_ in days),max(days,key=lambda r:r[1]),'result',actual['balance'],actual['dd'],actual['trades'][-1],len(actual['trades']),max(actual['days'],key=lambda r:r[1]))
 Path('docs/t6-hour.json').write_text(json.dumps(result,allow_nan=False,separators=(',',':')))
