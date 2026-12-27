"""Historical study: python scripts/t13.py CACHE. No arguments refreshes the public hourly snapshot."""
from t13_data import Path,sys,math,json,load,api,H,D,start,end,day,origin,bars,ThreadPoolExecutor
from t8 import outcome
import time
rules=json.loads(Path(__file__).with_name('t13-universe.json').read_text())
small={'ETH','SOL','DOGE'}

def scan(rows):
    # 25 closed hours, last hour is the potential first impulse.
    assert len(rows)==25
    prior=rows[:-1]
    o,h,l,c,v=rows[-1]
    width=sum(r[1]-r[2] for r in prior)/24
    avg=sum(r[4] for r in prior)/24
    if min(width,avg,h-l)<=0:return [0,0,0,0,0]
    a=(h-l)/width
    vol=v/avg
    d=1 if c>o else -1
    active=a>=2 and vol>=1.5 and v>=1e6 and prior[-1][1]-prior[-1][2]<2*width and c!=o
    side=0
    if active:
        hi=max(r[1] for r in prior)
        lo=min(r[2] for r in prior)
        if c>hi and c>=h-.2*(h-l):side=1
        elif c<lo and c<=l+.2*(h-l):side=-1
        elif lo<c<hi and h>hi and l>=lo:side=-1
        elif lo<c<hi and l<lo and h<=hi:side=1
    return [a,vol,a*math.sqrt(vol),d if active else 0,side]

def pick(signals,mode):
    pool=[(x[2],s,x[4] if mode in (0,3) else x[3]) for s,x in signals.items()
          if (mode!=0 or s in small) and (x[4] if mode in (0,3) else x[3])]
    if not pool:return
    score,s,d=max(pool)
    return s,-d if mode==2 else d

def candidates(data):
    events=[]
    for i in range((start-origin)//H,(end-origin)//H):
        t=origin+i*H
        if t//H%4==0:continue
        signals={s:scan(b[i-26:i-1]) for s,(b,_,_) in data.items()}
        trades=[]
        for mode in range(4):
            choice=pick(signals,mode)
            if not choice:
                trades.append(None)
                continue
            s,d=choice
            b,m,f=data[s]
            charge=max(0,d*f.get(t//H,0))
            trades.append((s,d,*outcome([b[i][:4]],[m[i]],d),charge))
        if any(trades):events.append((t,trades))
    return events

def simulate(events,mode,cost=.001,reset=False):
    cash=peak=100.;dd=fees=gross=0.
    wins=skipped=longs=liqs=0
    halt=None;days={};counts={}
    for t,trades in events:
        trade=trades[mode]
        if not trade:continue
        date=day(t)
        if reset and date not in days:cash=peak=100.
        s,d,p,x,charge=trade
        r=rules[s]
        q=math.floor(.22*cash/p/r['step']+1e-10)*r['step']
        if q<r['qty'] or q*p<r['minimum']:
            skipped+=1
            continue
        pnl=q*d*(x-p) if x is not None else -.2*q*p
        fee=q*charge+cost*q*(p+(x or 0))
        fees+=fee;gross+=pnl
        cash+=pnl-fee
        days[date]=cash-100
        counts[s]=counts.get(s,0)+1
        wins+=int(pnl>fee);longs+=int(d==1);liqs+=int(x is None)
        peak=max(peak,cash);dd=max(dd,1-cash/peak)
        if not reset and dd>=.05:
            halt=date
            break
    if reset:return dict(hits=sum(x>=50 for x in days.values()),best=max(days.values(),default=0))
    return dict(balance=cash,dd=dd,fees=fees,gross=gross,wins=wins,skipped=skipped,longs=longs,liq=liqs,
                count=sum(counts.values()),counts=counts,halt=halt)

def period(events,a,b):
    subset=[e for e in events if a<=e[0]<b]
    rows=[]
    for i in range(4):
        rows.append(dict(base=simulate(subset,i),stress=simulate(subset,i,.0015),daily=simulate(subset,i,reset=True)))
    return dict(first=day(a),last=day(b-D),days=(b-a)//D,rows=rows)

def snapshot():
    t=int(time.time()*1000)//H*H
    def read(s):
        try:
            rows=api(f'klines?symbol={s}USDT&interval=1h&startTime={t-25*H}&endTime={t-1}&limit=25')
            return scan(bars(rows,t-25*H))
        except Exception:return None
    with ThreadPoolExecutor(5) as pool:
        signals=dict(zip(rules,pool.map(read,rules)))
    if not any(signals.values()):raise RuntimeError('No valid quotes')
    return dict(time=t,signals=signals)

if __name__=='__main__':
    if len(sys.argv)>1:
        data={s:load(Path(sys.argv[1]),s) for s in rules}
        events=candidates(data)
        result=[period(events,start,end)]+[period(events,a,a+30*D) for a in range(start,end,30*D)]
        f='docs/t13.json'
    else:
        result=snapshot()
        f='docs/t13-scan.json'
    Path(f).write_text(json.dumps(result,allow_nan=False,indent=1))
