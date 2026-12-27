"""python scripts/t5.py ../scratch/perps-t3.json ../scratch/t5-vol.json"""
from pathlib import Path
import json,sys,hashlib,itertools,math
from t3 import source,start,end,day,step,quantity,filters,assets
split=1735689600000 # 1 Jan 2025 UTC
fee=.0005
def prepare(data,v):
 out={};rates={}
 for s in assets:
  bars=data[s]['klines']
  assert len(bars)==len(v[s])==len(data[s]['markPriceKlines'])
  rates[s]={(t-source)//step:(rate,price) for t,rate,price in data[s]['fundingRate']}
  out[s]=[None]*180
  for i in range(180,len(bars)+1):
   _,h,l,c=bars[i-1]
   prior=sum(v[s][i-31:i-1])/30
   multiple=v[s][i-1]/prior if prior and v[s][i-1]>=1e7 else 0
   trend=c-sum(b[3] for b in bars[i-180:i])/180
   direction=1 if trend>0 else -1 if trend<0 else 0
   edge=(c-l)/(h-l) if h>l else .5
   breaks=[]
   if multiple>=1.5:
    for w in [30,60]:
     prev=bars[i-1-w:i-1]
     if (direction==1 and edge>=.75 and c>max(b[1] for b in prev)) or (direction==-1 and edge<=.25 and c<min(b[2] for b in prev)):breaks.append(w)
   out[s].append((direction,multiple,breaks))
 return out,rates
def run(data,prepared,params,begin,finish,slip=.0002):
 w,mult,trail,both=params
 signals,rates=prepared
 drag=.0003+slip
 equity=cash=peak=daily=100.
 worst=dd=0.
 p=None
 trades=[];curve={};skipped=0;halt=False
 lo=(begin-source)//step;hi=(finish-source)//step
 for i in range(lo,hi):
  t=source+i*step
  if t%86400000==0:daily=equity
  floor=max(peak*.95,daily*.98)
  if not halt and p is None and equity>floor:
   d=signals['BTC'][i][0]
   if d==1 or (d==-1 and both):
    picks=[]
    for s in assets:
     direction,ratio,breaks=signals[s][i]
     if direction==d and ratio>=mult and w in breaks:picks.append((ratio,s))
    for ratio,s in sorted(picks,reverse=True):
     candles=data[s]['klines']
     o=candles[i][0]
     bound=min(b[2] for b in candles[i-trail:i]) if d==1 else max(b[1] for b in candles[i-trail:i])
     if d*(o-bound)<=0:continue
     entry=o*(1+drag*d)
     stop=o*(1-d*min(.08,max(.02,abs(o-bound)/o)))
     close=stop*(1-d*drag)
     unit=d*(entry-close)+fee*(entry+close)
     gross=min(.15*equity,.005*equity*entry/unit)
     q=quantity(s,entry,gross)
     if q*o<filters[s]['notional'] or equity-q*unit<=floor:
      skipped+=1;continue
     charge=fee*q*entry
     cash-=charge
     p=dict(s=s,d=d,entry=entry,q=q,stop=stop,open=t,fee=charge,funding=0.,multiple=ratio,before=equity)
     break
  if p:
   s,d,q=p['s'],p['d'],p['q']
   candles=data[s]['klines']
   marks=data[s]['markPriceKlines']
   o,h,l,c=candles[i]
   if p['open']<t:
    if i in rates[s]:
     rate,price=rates[s][i]
     amount=d*q*(price or marks[i][0])*rate
     cash-=amount;p['funding']+=amount
    if d==1:p['stop']=max(p['stop'],min(b[2] for b in candles[i-trail:i]))
    else:p['stop']=min(p['stop'],max(b[1] for b in candles[i-trail:i]))
   # Invert net liquidation value at stop. Lock 20% of the remaining room.
   targetCash=equity-.8*max(0,equity-floor)
   protect=((targetCash-cash)/q+d*p['entry'])/((d-fee)*(1-d*drag))
   p['stop']=(max if d==1 else min)(protect,p['stop'])
   stop=p['stop']
   liq=p['entry']*(1-d/3)/(1-d*.01)
   liquidated=marks[i][2]<=liq if d==1 else marks[i][1]>=liq
   hit=l<=stop if d==1 else h>=stop
   def value(price):
    fill=price*(1-d*drag)
    return cash+q*(d*(fill-p['entry'])-fee*fill)
   equity=value(marks[i][3])
   if hit or liquidated or i==hi-1 or equity<=floor:
    reason='liquidation' if liquidated else 'stop' if hit else 'end' if i==hi-1 else 'limit'
    price=((min if d==1 else max)(o,stop) if hit else c)
    before=p['before']
    if liquidated:
     price=liq
     cash-=p['entry']*q/3
    else:
     cash=value(price)
     p['fee']+=fee*q*price*(1-d*drag)
    equity=cash
    trades.append(dict(**p,out=t,why=reason,price=price,net=cash-before))
    p=None
  peak=max(peak,equity)
  dd=max(dd,1-equity/peak);worst=max(worst,1-equity/daily)
  if dd>=.05:halt=True
  curve[day(t)]=equity
 assert abs(sum(r['net'] for r in trades)-equity+100)<1e-6
 prev=100.;years={};days=[]
 for date,val in curve.items():
  years[date[:4]]=years.get(date[:4],0)+val-prev
  days.append(val-prev);prev=val
 return dict(net=equity-100,n=len(trades),skipped=skipped,dd=dd,worst=worst,years=years,halt=halt,days=len(set(day(r['out']) for r in trades)),best=max(days),low=min(days),wins=sum(r['net']>0 for r in trades),without=equity-100-max([0]+[r['net'] for r in trades]),trades=trades)
def evaluate(data,prep,params,a,b):
 r=run(data,prep,params,a,b)
 stress=run(data,prep,params,a,b,.0004)
 r.update(params=params,stress=stress['net'],stressDD=stress['dd'],score=min(r['net'],r['without'],stress['net']),eligible=r['n']>=30 and max(r['dd'],stress['dd'])<.05)
 return r
def build(path,vol):
 assert hashlib.sha256(path.read_bytes()).hexdigest()==json.loads(Path('docs/t3.json').read_text())['hash']
 data=json.loads(path.read_bytes());prep=prepare(data,json.loads(vol.read_bytes()))
 grid=[]
 for p in itertools.product([30,60],[1.5,2.5],[12,24],[False,True]):
  trial=evaluate(data,prep,p,start,split)
  trial.pop('trades')
  grid.append(trial)
 best=max((a for a in grid if a['eligible']),key=lambda x:x['score'],default=None)
 print('train',best)
 if not best:return
 result=dict(grid=grid,volHash=hashlib.sha256(vol.read_bytes()).hexdigest())
 for name,a,b in [('training',start,split),('validation',split,end),('full',start,end)]:
  result[name]=evaluate(data,prep,best['params'],a,b)
  print(name,{key:v for key,v in result[name].items() if key!='trades'})
 Path('docs/t5.json').write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
if __name__=='__main__':build(Path(sys.argv[1]),Path(sys.argv[2]))
