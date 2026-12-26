"""Build a separate three-month training set for the paper terminal."""
import csv,io,json,zipfile,datetime as dt,subprocess,math,hashlib
from pathlib import Path
from minutes import assets,plans,signals,cache

def previous(d):
 return (d-dt.timedelta(days=1)).replace(day=1)
def get(s,d):
 key=f'{s}USDT-1m-{d:%Y-%m}.zip'
 url=f'https://data.binance.vision/data/spot/monthly/klines/{s}USDT/1m/{key}'
 path=cache/f'{s}USDT-{d:%Y-%m}.zip'
 def fetch(link):
  return subprocess.check_output(['curl','--max-time','15','-fsSL',link])
 digest=fetch(url+'.CHECKSUM').decode().split()[0]
 content=path.read_bytes() if path.exists() else fetch(url)
 if hashlib.sha256(content).hexdigest()!=digest:raise ValueError(key)
 if not path.exists():path.write_bytes(content)
 with zipfile.ZipFile(io.BytesIO(content)) as z:
  yield from csv.reader(io.TextIOWrapper(z.open(key[:-4]+'.csv')))

def build(today):
 dates=[today.replace(day=1,hour=0,minute=0,second=0,microsecond=0)]
 for _ in range(3):dates.insert(0,previous(dates[0]))
 origin=int(dates[0].timestamp())
 cuts=[(int(d.timestamp())-origin)//60 for d in dates]
 events=[]
 for i,s in enumerate(assets):
  bars=[]
  for j,d in enumerate(dates[:-1]):
   for r in get(s,d):
    assert int(r[0])==(origin+60*len(bars))*1000000
    o,h,l,c,v,b=map(float,[*r[1:5],r[7],r[10]])
    assert 0<l<=min(o,c)<=max(o,c)<=h and 0<=b<=v and math.isfinite(h+v)
    bars.append((o,h,l,c,v,b))
   assert len(bars)==cuts[j+1]
  events.extend(signals(bars,i,cuts[1:]))
 return dict(assets=assets,plans=plans,origin=origin,cuts=cuts+[cuts[-1]],rows=sorted(events,key=lambda r:(r[0],-r[7],r[1])))
if __name__=='__main__':
 now=dt.datetime.now(dt.timezone.utc)
 out=Path('docs/training.json')
 if out.exists():
  old=json.loads(out.read_text())
  if old['origin']+old['cuts'][3]*60==int(now.replace(day=1,hour=0,minute=0,second=0,microsecond=0).timestamp()):quit()
 result=build(now)
 out.write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
