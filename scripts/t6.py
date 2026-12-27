"""python scripts/t6.py <perps-t3.json> <t5-vol.json> <minute-cache>"""
from pathlib import Path
import hashlib,json,math,sys,statistics
from t3 import assets,source,start,end,step,day,filters,quantity
from margin_data import api
lo=(start-source)//step
hi=(end-source)//step
def bound(bars):
 # Favourable order even inside a bar; across bars enforce temporal order.
 low=math.inf;high=0;best=0
 for h,l in bars:
  low=min(low,l);high=max(high,h)
  best=max(best,h/low-1,1-l/high)
 return best
def benchmark(data,cache):
 days=[];adjusted=[]
 for i in range(lo,hi,6):
  t=source+i*step
  bars={s:[[(b[1],b[2])] for b in data[s]['klines'][i:i+6]] for s in assets}
  def scores():
   one=max(bound(sum(bars[s],[])) for s in assets)*25
   six=100*(math.prod(1+.25*max(bound(bars[s][j]) for s in assets) for j in range(6))-1)
   return [one,six]
  raw=scores()
  if max(raw)>=50:
   for s in assets:
    minutes=[]
    for j in (0,720):
     f=cache/f'{s}-{t}-{j}.json'
     if not f.exists():
      a=t+j*60000
      result=api(f'klines?symbol={s}USDT&interval=1m&startTime={a}&endTime={a+720*60000-1}&limit=720')
      assert len(result)==720
      f.write_text(json.dumps(result))
     minutes.extend(json.loads(f.read_text()))
    assert len(minutes)==1440 and all(r[0]==t+k*60000 and 0<float(r[3])<=float(r[2]) for k,r in enumerate(minutes))
    for j in range(6):
     points=[(float(r[2]),float(r[3])) for r in minutes[j*240:j*240+240]]
     assert (max(h for h,l in points),min(l for h,l in points))==bars[s][j][0]
     bars[s][j]=points
   adjusted.append(dict(date=day(t),raw=raw,refined=scores()))
  days.append([day(t),*scores()])
 return dict(days=days,audit=adjusted)
def candidates(data,vol,i):
 out=[]
 for s in assets:
  bars=data[s]['klines']
  prev=bars[i-7:i-1]
  top=max(b[1] for b in prev);base=min(b[2] for b in prev)
  o,h,l,c=bars[i-1]
  average=sum(vol[s][i-31:i-1])/30
  if average<=0 or vol[s][i-1]<max(1e7,1.5*average) or not base<c<top:continue
  if l<base and h<=top and c>(h+l)/2:d=1
  elif h>top and l>=base and c<(h+l)/2:d=-1
  else:continue
  out.append((vol[s][i-1]/average,s,d))
 return sorted(out,reverse=True)
def run(data,signals,begin,finish,slip=.0002,bar=step):
 perday=86400000//bar
 cash=peak=100.;dd=0;halt=False;trades=[];days=[];skips=0
 fee=.0005;drag=.0003+slip
 for i in range(begin,finish):
  t=source+i*bar
  if i%perday==0:daily=cash
  if not halt:
   for multiple,s,d in signals[i]:
    o,h,l,c=data[s]['klines'][i]
    entry=o*(1+drag*d)
    stop=entry*(1-.02*d)
    stopfill=stop*(1-d*drag)
    unit=(entry-stopfill)*d+fee*(entry+stopfill)
    limit=min(.005*cash,cash-.98*daily,cash-.95*peak)
    if limit<=0:break
    q=quantity(s,entry,min(.25*cash,entry*limit/unit))
    if q*o<filters[s]['notional']:
     skips+=1;continue
    mark=data[s]['markPriceKlines'][i]
    liq=entry*(1-.2*d)/(1-.01*d)
    lost=mark[2]<=liq if d==1 else mark[1]>=liq
    hit=l<=stop if d==1 else h>=stop
    price=(stop if hit else c)*(1-d*drag)
    costs=fee*q*(entry+(0 if lost else price))
    net=(-entry*q/5 if lost else d*q*(price-entry))-costs
    trades.append(dict(t=t,s=s,d=d,net=net,fee=costs,qty=q,entry=entry,exit=liq if lost else price,why='liq' if lost else 'stop' if hit else 'time',before=cash))
    cash+=net
    peak=max(peak,cash);dd=max(dd,1-cash/peak)
    halt=dd>=.05
    break
  if i%perday==perday-1:days.append([day(t),cash-daily,cash])
 return dict(balance=cash,dd=dd,halt=halt,skips=skips,trades=trades,days=days)
def build(path,volfile,cache):
 cache.mkdir(exist_ok=True)
 for p,ref,key in [(path,'t3','hash'),(volfile,'t5','volHash')]:
  assert hashlib.sha256(p.read_bytes()).hexdigest()==json.loads(Path('docs/'+ref+'.json').read_text())[key]
 data=json.loads(path.read_bytes());v=json.loads(volfile.read_bytes())
 signals={i:candidates(data,v,i) for i in range(lo,hi)}
 a=run(data,signals,lo,hi)
 stress=run(data,signals,lo,hi,.0004)
 months=[]
 for i in range(lo,hi,6):
  key=day(source+i*step)[:7]
  if day(source+i*step)[-2:]!='01':continue
  j=i+6
  while j<hi and day(source+j*step)[:7]==key:j+=6
  r=run(data,signals,i,j)
  months.append([key,r['balance'],r['dd'],len(r['trades'])])
 print(a['balance'],a['dd'],len(a['trades']),a['trades'][-1],max(a['days'],key=lambda x:x[1]),stress['balance'],sum(m[1]>100 for m in months),flush=True)
 b=benchmark(data,cache)
 print(b['audit'],max(b['days'],key=lambda x:x[2]),max(b['days'],key=lambda x:x[1]))
 Path('docs/t6.json').write_text(json.dumps(dict(base=a,stress=stress['balance'],months=months,benchmark=b),allow_nan=False,separators=(',',':')))
if __name__=='__main__':build(*map(Path,sys.argv[1:]))
