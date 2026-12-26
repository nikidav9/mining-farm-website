"""T1. See docs/trend-protocol.md. UTC timestamps mark candle opens."""
import json,sys,random,math,statistics,hashlib
from pathlib import Path
from trend_data import assets,epoch,step,dt,load
def day(t):return dt.datetime.fromtimestamp(t/1000,dt.timezone.utc).date().isoformat()
BASE=(60,24,180)
def phase(btc,i):
 assert i>=180
 closes=[x[3] for x in btc[i-180:i]]
 spread=sum(closes[-30:])/30-sum(closes[-90:])/90
 deviation=closes[-1]-sum(closes)/180
 return 'up' if deviation>0 and spread>0 else 'down' if deviation<0 and spread<0 else 'flat'

def simulation(data,origin,start,end,slip=.0002,liquidate=True,params=BASE,delay=0,adaptive=False,daily_log=None):
 window,trail,regime=params
 assert start-origin>=step*(max(window+1,regime)+delay)
 assert start-origin>=180*step and start<end
 buy=(1+.0003)*(1+slip)*1.001
 sell=(1-.0003)*(1-slip)*.999
 cash=capital=peak=daily=10000.
 worst=dd=0.
 halted=False
 positions={}
 trades=[]
 dates={}
 first=(start-origin)//step
 last=(end-origin)//step
 assert all(len(data[s])>=last for s in assets)
 def close(s,price,reason):
  nonlocal cash
  p=positions.pop(s)
  proceeds=price*p['qty']*sell
  cash+=proceeds
  trades.append(dict(**p,s=s,exit=price,out=t,reason=reason,net=proceeds-p['cost']))
 for i in range(first,last):
  t=origin+i*step
  if t%86400000==0:daily=capital
  risk=.0012
  if adaptive:
   mode=phase(data['BTC'],i-delay)
   window=30 if mode=='up' else 60
   trail=12 if mode=='down' else 24
   if mode=='flat':risk/=2
  for s,p in positions.items():
   p['stop']=max(p['stop'],min(b[2] for b in data[s][i-trail:i]))
  allowed=capital>daily*.98 and not halted
  j=i-delay
  if allowed and len(positions)<2 and data['BTC'][j-1][3]>sum(b[3] for b in data['BTC'][j-regime:j])/regime:
   signals=[]
   for s in assets:
    bars=data[s]
    if s not in positions and bars[j-1][3]>max(r[1] for r in bars[j-window-1:j-1]):
     signals.append((bars[j-1][3]/bars[j-window-1][3],s))
   for _,s in sorted(signals,reverse=True):
    if len(positions)>=2:break
    entry=data[s][i][0]
    channel=min(r[2] for r in data[s][i-trail:i])
    if entry<=channel:continue
    stop=max(.9*entry,min(.98*entry,channel))
    qty=min(capital*.05/(entry*buy),capital*risk/(entry*buy-stop*sell))
    cost=qty*entry*buy
    reserve=sum(max(0,p['qty']*(data[k][i-1][3]-p['stop'])*sell) for k,p in positions.items())
    if cash<cost or capital-reserve-(cost-qty*stop*sell)<=max(.98*daily,.95*peak):continue
    cash-=cost
    positions[s]=dict(start=t,entry=entry,qty=qty,cost=cost,stop=stop)
  for s,p in list(positions.items()):
   o,h,l,c=data[s][i]
   if l<=p['stop']:close(s,min(o,p['stop']),'gap' if o<p['stop'] else 'stop')
   elif liquidate and i==last-1:close(s,c,'end')
  capital=cash+sum(p['qty']*data[s][i][3]*sell for s,p in positions.items())
  peak=max(peak,capital)
  dd=max(dd,1-capital/peak)
  worst=max(worst,1-capital/daily)
  if capital<=.95*peak or capital<=.98*daily:
   halted|=capital<=.95*peak
   for s in list(positions):close(s,data[s][i][3],'limit')
  dates[day(t)]=capital
  if daily_log is not None:daily_log[day(t)]=capital
  assert len(positions)<=2 and cash>=0
 assert abs(capital-10000-sum(t['net'] for t in trades)-sum(p['qty']*data[s][last-1][3]*sell-p['cost'] for s,p in positions.items()))<1e-6
 years={};months={};best=0;prev=10000
 for d,v in dates.items():
  best=max(best,v-prev)
  years[d[:4]]=years.get(d[:4],0)+v-prev
  months[d[:7]]=months.get(d[:7],0)+v-prev
  prev=v
 btc=500*(data['BTC'][last-1][3]*sell/(data['BTC'][first][0]*buy)-1)
 return dict(start=start,end=end,net=capital-10000,btc=btc,dd=dd,worst=worst,withoutBest=capital-10000-best,years=years,months=months,
  n=len(trades),days=len(set(day(r['out']) for r in trades)),wins=sum(r['net']>0 for r in trades),trades=trades,positions=positions,halted=halted)
def report(data,origin,start,end,liquidate=True,params=BASE,adaptive=False):
 a=simulation(data,origin,start,end,liquidate=liquidate,params=params,adaptive=adaptive)
 b=simulation(data,origin,start,end,.0004,liquidate,params,adaptive=adaptive)
 a.update(stress=b['net'],stressDD=b['dd'])
 a['passes']=a['n']>=100 and a['days']>=30 and min(a['net'],a['withoutBest'],a['stress'])>0 and max(a['dd'],b['dd'])<.05 and max(a['worst'],b['worst'])<.02
 # Circular 3-month blocks. Interval expressed in USDT over the same number of months.
 v=list(a['months'].values())
 if len(v)>=12:
  rng=random.Random(867)
  def trial():
   out=[]
   while len(out)<len(v):
    i=rng.randrange(len(v))
    out.extend((v+v)[i:i+3])
   return sum(out[:len(v)])
  dist=sorted(trial() for _ in range(5000))
  a['interval']=[dist[125],dist[4874]]
 return a
if __name__=='__main__':
 path=Path(sys.argv[1])
 data=json.loads(path.read_text())
 meta={'hash':hashlib.sha256(path.read_bytes()).hexdigest()}
 for name,start,end in [('early','2021-01-01','2023-01-01'),('check','2023-01-01','2026-12-01')]:
  a=report(data,epoch('2020-11-01'),epoch(start),epoch(end))
  meta[name]=a
  print(name,{k:v for k,v in a.items() if k not in ['months','trades']})
 Path('docs/trend-results.json').write_text(json.dumps(meta,separators=(',',':'),allow_nan=False))
