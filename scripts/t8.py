"""python scripts/t8.py ../scratch/hourcache ../scratch/perps-t3.json
Without arguments update forward sample only, after each full UTC day."""
import sys,json,statistics,datetime
from pathlib import Path
from t6_hours import history
from t3 import start,source,end,assets,quantity,day
from margin_data import api
H=3600000
D=24*H
cut=end+26*D
sizes=(.22,.99,2.97,4.95)

def choose(data,i):
    found=[]
    for s,(bars,marks,v) in data.items():
        c=bars[i-1][3]
        prior=bars[i-25:i-1]
        avg=sum(v[i-25:i-1])/24
        if avg<=0 or v[i-1]<max(1e7,avg*1.5):continue
        if c>max(x[1] for x in prior):d=1
        elif c<min(x[2] for x in prior):d=-1
        else:continue
        found.append((v[i-1]/avg,s,d))
    return max(found,default=None)

def outcome(bars,marks,d):
    entry=bars[0][0]
    stop=entry*(1-d*.02)
    for (o,h,l,c),mark in zip(bars,marks):
        if d*((mark[2 if d==1 else 1])/entry-1)<=-.19:return entry,None
        if d*((l if d==1 else h)-stop)<=0:return entry,min(o,stop) if d==1 else max(o,stop)
    return entry,c

def signals(data,first,last,base,accept=None):
    result=[]
    for t in range(first,last,D):
        trades=[]
        for j in [1,9,17]:
            i=(t-base)//H+j
            pick=choose(data,i)
            if pick:
                _,s,d=pick
                if accept and not accept(data,i,s,d):continue
                b,m,_=data[s]
                trades.append((s,d,*outcome(b[i:i+6],m[i:i+6],d)))
        result.append((day(t),trades))
    return result

def replay(days,size,cost,reset):
    cash=peak=100.
    dd=0
    halted=False
    count=liq=0
    values=[]
    for date,trades in days:
        if reset:cash=100.
        before=cash
        for s,d,p,x in trades:
            if halted:break
            q=quantity(s,p,cash*size)
            if not q:continue
            count+=1
            if x is None:liq+=1
            cash+=q*(-p*(.2+cost) if x is None else d*(x-p)-cost*(p+x))
            if not reset:
                peak=max(peak,cash)
                dd=max(dd,1-cash/peak)
                halted=size==sizes[0] and dd>=.05
        values.append((cash-before,date))
    if not reset:return dict(balance=cash,dd=dd,halt=halted,count=count,liq=liq)
    return dict(best=max(values),worst=min(values),mean=statistics.mean(x for x,_ in values),
        hits=sum(x>=50 for x,_ in values),green=sum(x>0 for x,_ in values),active=sum(x!=0 for x,_ in values))

def report(days):
    return dict(first=days[0][0],last=days[-1][0],days=len(days),rows=[
        dict(size=size,daily=replay(days,size,.001,True),base=replay(days,size,.001,False),
             stress=replay(days,size,.0015,False)) for size in sizes])

def fresh(first,last,build=signals):
    base=first-2*D
    data={}
    for s in assets:
        series=[]
        for kind in ['klines','markPriceKlines']:
            rows=[]
            for t in range(base,last,1000*H):
                rows+=api(f'{kind}?symbol={s}USDT&interval=1h&startTime={t}&endTime={last-1}&limit=1000')
            assert len(rows)==(last-base)//H
            bars=[]
            for i,r in enumerate(rows):
                o,h,l,c=map(float,r[1:5])
                assert r[0]==base+i*H and r[6]==r[0]+H-1 and 0<l<=min(o,c)<=max(o,c)<=h
                bars.append((o,h,l,c))
            series.append(bars)
            if kind=='klines':vol=[float(r[7]) for r in rows]
        rates=api(f'fundingRate?symbol={s}USDT&startTime={first}&endTime={last-1}&limit=1000')
        assert [r['fundingTime']//H for r in rates]==list(range(first//H,last//H,8))
        data[s]=(*series,vol)
    return build(data,first,last,base)

if __name__=='__main__':
    if len(sys.argv)>1:
        data={}
        old=json.loads(Path(sys.argv[2]).read_bytes())
        for s in assets:
            b,v=history(s,Path(sys.argv[1]))
            assert all(t//H%8==0 for t,*_ in old[s]['fundingRate'])
            data[s]=(b['klines'],b['markPriceKlines'],v)
        results=[report(signals(data,start,end,source)),report(fresh(end,cut))]
        file='docs/t8.json'
    else:
        now=int(datetime.datetime.now(datetime.timezone.utc).timestamp()*1000)//D*D
        if now<=cut:sys.exit()
        results=report(fresh(cut,min(now,cut+180*D)))
        file='docs/t8-forward.json'
    Path(file).write_text(json.dumps(results,allow_nan=False,indent=1))
