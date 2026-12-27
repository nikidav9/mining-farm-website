"""T3: spot signals, separate isolated USDT perpetual replay, no orders."""
from trend import simulation,day,phase
from trend_data import assets,epoch,step
from margin_data import start as source,end
from pathlib import Path
import json,sys,hashlib,math,statistics
origin=epoch('2020-11-01')
start=epoch('2023-01-01')
filters=json.loads(Path(__file__).with_name('t3-filters.json').read_text())
def summary(curve):
 prev=100.
 days=[]
 for d,v in curve.items():
  days.append([v/prev-1,d])
  prev=v
 return dict(days=len(days),best=max(days),low=min(days),mean=statistics.mean(v for v,d in days),
  positive=sum(v>0 for v,d in days),half=sum(v>=.5 for v,d in days),double=sum(v>=1 for v,d in days))
def quantity(s,entry,gross):
 f=filters[s]
 qty=math.floor(gross/entry/f['stepSize']+1e-10)*f['stepSize']
 return qty if qty>=f['minQty'] and qty*entry>=f['notional'] else 0
minute_cache={}

def minute_series(rows,t):
 if not isinstance(rows,list) or len(rows)!=step//60000:
  raise ValueError('Incomplete minute window')
 converted=[]
 for i,r in enumerate(rows):
  if not isinstance(r,(list,tuple)) or len(r)<7 or r[0]!=t+i*60000 or r[6]!=r[0]+59999:
   raise ValueError('Misaligned minute window')
  o,h,l,c=map(float,r[1:5])
  if not all(math.isfinite(v) for v in (o,h,l,c)) or not 0<l<=min(o,c)<=max(o,c)<=h:
   raise ValueError('Invalid OHLC')
  converted.append((r[0],o,l))
 return converted

def cross_evidence(symbol,t,stop,liquidation,bars,marks):
 """First threshold-reaching minute, not execution or tick-level order."""
 audit=dict(symbol=symbol,stop=stop,threshold=liquidation,stopAt=None,markAt=None,fill=None,order='unresolved')
 try:
  traded=minute_series(bars,t)
  marked=minute_series(marks,t)
 except (TypeError,ValueError,OverflowError):
  return audit
 first=next((r for r in traded if r[2]<=stop),None)
 breach=next((r for r in marked if r[2]<=liquidation),None)
 if first is None or breach is None:
  return audit
 audit.update(stopAt=first[0],markAt=breach[0],fill=min(first[1],stop),
  order='stop_first' if first[0]<breach[0] else 'liquidation_first' if first[0]>breach[0] else 'same_minute')
 return audit

def resolve_cross(symbol,t,stop,liquidation):
 from margin_data import api
 from subprocess import CalledProcessError
 key=symbol,t
 if key not in minute_cache:
  try:
   series=[api(f'{kind}?symbol={symbol}USDT&interval=1m&startTime={t}&endTime={t+step-1}&limit=240')
    for kind in ('klines','markPriceKlines')]
  except (OSError,ValueError,CalledProcessError):
   # Data could not be fetched. No minute order is established.
   return cross_evidence(symbol,t,stop,liquidation,None,None)
  try:
   for rows in series:minute_series(rows,t)
  except (TypeError,ValueError,OverflowError):
   return cross_evidence(symbol,t,stop,liquidation,None,None)
  minute_cache[key]=series
 return cross_evidence(symbol,t,stop,liquidation,*minute_cache[key])

def bar_exit(symbol,t,o,l,mark_low,stop,liquidation,resolve=None):
 """Preserve the simulated rule; count cases where only bar data cannot order events."""
 if l<=stop and mark_low<=liquidation:
  audit=(resolve or resolve_cross)(symbol,t,stop,liquidation)
  if audit['order']=='stop_first':
   return 'stop',audit['fill'],dict(audit,simulatedReason='stop')
  # Same minute or unavailable/inconsistent minute data: conservative convention.
  return 'liq',liquidation,dict(audit,simulatedReason='liq')
 if mark_low<=liquidation:
  return 'liq',liquidation,None
 if l<=stop:
  return 'stop',min(o,stop),None
 return None,None,None

def cross_summary(crosses):
 counts=dict(stop_first=0,liquidation_first=0,same_minute=0,unresolved=0)
 for a in crosses:
  # Legacy frozen JSON has timestamps but no explicit order field.
  s,m=a.get('stopAt'),a.get('markAt')
  valid=all(type(q) is int and q>=0 and q%60000==0 for q in (s,m)) and s//step==m//step
  inferred='unresolved' if not valid else 'stop_first' if s<m else 'liquidation_first' if s>m else 'same_minute'
  order=a.get('order')
  counts[inferred if order is None or order==inferred else 'unresolved']+=1
 return dict(total=len(crosses),**counts)

def margin(data,perps,leverage,budget,slip=.0002,protect=False):
 cash=capital=peak=daily=100.
 dd=worst=0.
 halted=False
 rejected=liqs=blocked=0
 crosses=[]
 positions={};trades=[];curve={}
 fee=.0005
 drag=.0003+slip
 maintenance=.01
 rates={}
 for s in assets:
  series=perps[s]['fundingRate']
  assert series[0][0]-source<=2*step+60000 and end-series[-1][0]<=2*step+60000
  assert all(0<b[0]-a[0]<=2*step+60000 for a,b in zip(series,series[1:]))
  for ts,rate,price in series:
   rates.setdefault((s,(ts-source)//step),[]).append((rate,price))
 def close(s,price,why):
  nonlocal cash,liqs
  p=positions.pop(s)
  if why=='liq':
   liqs+=1
   pnl=-p['collateral']
   exitfee=0
  else:
   exitfee=price*(1-drag)*p['qty']*fee
   pnl=(price*(1-drag)-p['entry'])*p['qty']-exitfee
  cash+=pnl
  trades.append(dict(s=s,start=p['start'],out=t,mode=p['mode'],reason=why,notional=p['entry']*p['qty'],fees=p['fee']+exitfee,
   funding=p['funding'],net=pnl-p['fee']-p['funding']))
 for i in range((start-source)//step,(end-source)//step):
  t=source+i*step
  j=(t-origin)//step
  mode=phase(data['BTC'],j)
  if t%86400000==0:daily=capital
  trail=12 if mode=='down' else 24
  window=30 if mode=='up' else 60
  for s,p in positions.items():
   p['stop']=max(p['stop'],min(r[2] for r in perps[s]['klines'][i-trail:i]))
   for rate,price in rates.get((s,i),[]):
    cost=(price or perps[s]['markPriceKlines'][i][0])*p['qty']*rate
    p['funding']+=cost
    cash-=cost
  if not halted and capital>.98*daily and len(positions)<2 and data['BTC'][j-1][3]>sum(r[3] for r in data['BTC'][j-180:j])/180:
   picks=[]
   for s in assets:
    bars=data[s]
    if s not in positions and bars[j-1][3]>max(r[1] for r in bars[j-window-1:j-1]):
     picks.append((bars[j-1][3]/bars[j-window-1][3],s))
   for _,s in sorted(picks,reverse=True):
    if len(positions)>=2:break
    candles=perps[s]['klines']
    price=candles[i][0]
    channel=min(r[2] for r in candles[i-trail:i])
    if price<=channel:continue
    stop=max(price*.9,min(price*.98,channel))
    entry=price*(1+drag)
    unit=entry*(1+fee)-stop*(1-drag)*(1-fee)
    gross=capital*min(.05*leverage,budget*(.5 if mode=='flat' else 1)*entry/unit)
    qty=quantity(s,entry,gross)
    if not qty or qty*price<filters[s]['notional']:
     rejected+=1
     continue
    reserve=sum(max(0,perps[k]['markPriceKlines'][i-1][3]-p['stop'])*(1-drag)*(1-fee)*p['qty'] for k,p in positions.items())
    if min(cash,capital)-qty*unit-reserve<=max(.98*daily,.95*peak):
     blocked+=1
     continue
    collateral=qty*entry/leverage
    openfee=qty*entry*fee
    if cash<collateral+openfee+sum(p['collateral'] for p in positions.values()):continue
    cash-=openfee
    positions[s]=dict(start=t,entry=entry,fee=openfee,qty=qty,stop=stop,funding=0.,mode=mode,collateral=collateral)
  # Allocate 80% of the remaining loss budget equally before each bar.
  if protect and positions:
   marks={s:(p['entry']/(1-drag)/(1-fee) if p['start']==t else perps[s]['markPriceKlines'][i-1][3]) for s,p in positions.items()}
   equity=cash+sum((marks[s]*(1-drag)*(1-fee)-p['entry'])*p['qty'] for s,p in positions.items())
   room=max(0,equity-max(.98*daily,.95*peak))*.8/len(positions)
   for s,p in positions.items():
    p['stop']=max(p['stop'],marks[s]-room/(p['qty']*(1-drag)*(1-fee)))
  for s,p in list(positions.items()):
   o,h,l,c=perps[s]['klines'][i]
   liquidation=p['entry']*(1-1/leverage)/(1-maintenance)
   reason,price,audit=bar_exit(s,t,o,l,perps[s]['markPriceKlines'][i][2],p['stop'],liquidation)
   if audit:crosses.append(audit)
   if reason:close(s,price,reason)
   elif t+step==end:close(s,c,'end')
  capital=cash+sum((perps[s]['markPriceKlines'][i][3]*(1-drag)*(1-fee)-p['entry'])*p['qty'] for s,p in positions.items())
  peak=max(peak,capital)
  dd=max(dd,1-capital/peak)
  worst=max(worst,1-capital/daily)
  if capital<=.95*peak or capital<=.98*daily:
   halted|=capital<=.95*peak
   for s in list(positions):close(s,perps[s]['klines'][i][3],'limit')
   capital=cash
   dd=max(dd,1-capital/peak)
   worst=max(worst,1-capital/daily)
  curve[day(t)]=capital
 assert not positions and abs(sum(r['net'] for r in trades)-capital+100)<1e-7
 return dict(crosses=crosses,crossSummary=cross_summary(crosses),protect=protect,blocked=blocked,x=leverage,risk=budget,net=capital-100,halted=halted,dd=dd,worst=worst,rejected=rejected,n=len(trades),liqs=liqs,
  fees=sum(t['fees'] for t in trades),funding=sum(t['funding'] for t in trades),daily=summary(curve),trades=trades)
def build(a,b):
 assert hashlib.sha256(a.read_bytes()).hexdigest()==json.loads(Path('docs/trend-results.json').read_text())['hash']
 data=json.loads(a.read_text());perps=json.loads(b.read_text())
 spot=[]
 for name,params in [('T1',(60,24,180)),('T2',(30,24,180)),('T3',(30,24,180))]:
  curve={}
  v=simulation(data,origin,start,end,params=params,adaptive=name=='T3',daily_log=curve)
  spot.append(dict(name=name,net=v['net']/100,n=v['n'],dd=v['dd'],daily=summary({d:y/100 for d,y in curve.items()})))
 rows=[]
 for risk,protect in [(.0012,False),(.005,False),(.005,True)]:
  for x in [1,2,3,5]:
   v=margin(data,perps,x,risk,protect=protect)
   v['stress']=margin(data,perps,x,risk,.0004,protect)['net']
   rows.append(v)
   print(x,risk,v['n'],v['net'],v['dd'],v['daily']['best'],v['rejected'])
 print(spot[-1])
 Path('docs/t3.json').write_text(json.dumps(dict(spot=spot,scenarios=rows,filters=filters,hash=hashlib.sha256(b.read_bytes()).hexdigest()),separators=(',',':'),allow_nan=False))
if __name__=='__main__':build(*map(Path,sys.argv[1:]))
