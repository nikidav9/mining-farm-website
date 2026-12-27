"""Read-only replay. python scripts/t4.py CACHE_OF_T3.json DIRECTORY_FOR_MINUTES"""
import hashlib,sys,json,math,statistics,concurrent.futures
from pathlib import Path
from t3 import quantity,filters,assets,source,start,end,step,day
from margin_data import api
cases=[(5,3),(5,5),(20,5),(50,10),(90,10),(90,20)]
fee=drag=.0005
def choose(data,i):
 signals=[]
 for s in assets:
  bars=data[s]['klines']
  yesterday=bars[i-7:i-1]
  top=max(r[1] for r in yesterday)
  floor=min(r[2] for r in yesterday)
  close=bars[i-1][3]
  if close>top:signals.append((close/top-1,s,1))
  if close<floor:signals.append((1-close/floor,s,-1))
 return max(signals,default=None)
def touches(c,m,d,stop,liq,target):
 low,high=(2,1) if d==1 else (1,2)
 return [name for name,hit in [('liq',d*(m[low]-liq)<=0),('stop',d*(c[low]-stop)<=0),('goal',d*(c[high]-target)>=0)] if hit]
def intrabar(cache,s,t,d,stop,liq,target):
 def load(kind):
  path=cache/f'{kind}-{s}-{t}.json'
  if not path.exists():
   rows=api(f'{kind}?symbol={s}USDT&interval=1m&startTime={t}&endTime={t+step-1}&limit=240')
   assert len(rows)==240
   path.write_text(json.dumps(rows))
  rows=json.loads(path.read_text())
  parsed=[]
  for j,r in enumerate(rows):
   assert r[0]==t+j*60000 and r[6]==r[0]+59999
   o,h,l,c=map(float,r[1:5])
   assert 0<l<=min(o,c)<=max(o,c)<=h
   parsed.append((o,h,l,c))
  assert len(parsed)==240
  return parsed
 for j,(c,m) in enumerate(zip(load('klines'),load('markPriceKlines'))):
  hits=touches(c,m,d,stop,liq,target)
  if hits:return hits[0],c[0],j,len(hits)>1
 raise ValueError((s,t))
def replay(data,rates,s,i,d,coll,x,cache,collect,balance=100):
 entry=data[s]['klines'][i][0]*(1+d*drag)
 stop=entry*(1-.02*d)
 stopfill=stop*(1-d*drag)
 unit=d*(entry-stopfill)+fee*(entry+stopfill)
 gross=(min(coll*x,entry*.5/unit) if coll==5 else coll*x)*balance/100
 q=quantity(s,entry,gross)
 if q<=0 or q*data[s]['klines'][i][0]<filters[s]['notional']:return None
 notional=q*entry
 liq=entry*(1-d/x)/(1-d*.01)
 funding=0
 for j in range(i,i+5):
  c=data[s]['klines'][j]
  m=data[s]['markPriceKlines'][j]
  t=source+j*step
  if j>i and j in rates[s]:
   rate,mark=rates[s][j]
   funding+=d*q*(mark or m[0])*rate
  target=((50+funding)/q+(d+fee)*entry)/(d-fee)/(1-d*drag)
  hits=touches(c,m,d,stop,liq,target)
  o=c[0];minute=None;tie=False
  if len(hits)>1:
   if collect is not None:
    collect.setdefault((s,t),(d,stop,liq,target))
    return None
   reason,o,minute,tie=intrabar(cache,s,t,d,stop,liq,target)
  elif hits:reason=hits[0]
  elif j==i+4:reason='time'
  else:continue
  if reason=='liq':
   fees=fee*notional
   net=-notional/x-fees-funding
  else:
   level=(min(o,stop) if d==1 else max(o,stop)) if reason=='stop' else target if reason=='goal' else c[3]
   price=level*(1-d*drag)
   fees=q*(price+entry)*fee
   net=d*q*(price-entry)-fees-funding
  return dict(date=day(t),s=s,d=d,net=round(net,8),notional=round(notional,6),fees=round(fees,8),funding=round(funding,8),why=reason,minute=minute,tie=tie)
def simulate(data,cache):
 rates={}
 for s in assets:
  rates[s]={(ts-source)//step:(r,p) for ts,r,p in data[s]['fundingRate']}
  assert len(rates[s])==(end-source)//(step*2)
 signals=[]
 for i in range((start-source)//step+1,(end-source)//step,6):
  pick=choose(data,i)
  if pick:signals.append((pick[1],i,pick[2]))
 days=(end-start)//86400000
 needed={}
 for cap,x in cases:
  for s,i,d in signals:replay(data,rates,s,i,d,cap,x,cache,needed)
 print('Intrabar checks',len(needed),flush=True)
 def resolve(key):
  intrabar(cache,*key,*needed[key])
 with concurrent.futures.ThreadPoolExecutor(3) as pool:list(pool.map(resolve,needed))
 out=[]
 for cap,x in cases:
  trades=[t for s,i,d in signals if (t:=replay(data,rates,s,i,d,cap,x,cache,None))]
  nums=[t['net'] for t in trades]
  a=dict(cap=cap,x=x,days=days,signals=len(signals),n=len(nums),hits=sum(n>=50 for n in nums),lost=sum(n<0 for n in nums),breach=sum(n<=-2 for n in nums),worst=min(nums),best=max(nums),mean=sum(nums)/days,median=statistics.median(nums),liqs=sum(t['why']=='liq' for t in trades),ties=sum(t['tie'] for t in trades))
  print(a,flush=True)
  def carry(first,last):
   balance=peak=100.
   dd=0.
   sequence=[]
   for s,i,d in signals:
    if not first<=source+i*step<last:continue
    deal=replay(data,rates,s,i,d,cap,x,cache,None,balance)
    if not deal:continue
    balance+=deal['net']
    peak=max(peak,balance)
    dd=max(dd,1-balance/peak)
    sequence.append(dict(**deal,balance=balance))
    if dd>=.05:break
   return balance,dd,sequence
  balance,dd,continuous=carry(start,end)
  months=[]
  for first in range(start,end,86400000):
   if not day(first).endswith('-01'):continue
   last=first+86400000
   while last<end and not day(last).endswith('-01'):last+=86400000
   final,decrease,path=carry(first,last)
   months.append(dict(month=day(first)[:7],balance=final,dd=decrease,n=len(path),hits=sum(p['net']>=50 for p in path)))
  print('monthly',sum(m['dd']>=.05 for m in months),sum(m['balance']>100 for m in months),statistics.median(m['balance'] for m in months))
  print('continuous',len(continuous),balance,dd,continuous[-1]['date'])
  out.append(dict(**a,trades=trades,months=months,continuous=continuous,drawdown=dd,balance=balance))
 return out
if __name__=='__main__':
 path=Path(sys.argv[1]);cache=Path(sys.argv[2]);cache.mkdir(exist_ok=True)
 assert hashlib.sha256(path.read_bytes()).hexdigest()==json.loads(Path('docs/t3.json').read_text())['hash']
 result=simulate(json.loads(path.read_text()),cache)
 Path('docs/t4.json').write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
