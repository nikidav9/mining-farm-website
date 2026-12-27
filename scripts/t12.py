"""python scripts/t12.py ../scratch/t12"""
from t12_data import M,D,assets,start,end,day,series,funding,Path
from t3 import quantity
import json,math,sys
tick={'SOL':.01,'ETH':.01,'DOGE':.00001}

def signal(b,i):
    # Signal uses only completed five-minute candles.
    tr=[];vol=[]
    for j in range(i-125,i-5,5):
        prev=b[j-1][3]
        bars=b[j:j+5]
        tr.append(max(prev,max(x[1] for x in bars))-min(prev,min(x[2] for x in bars)))
        vol.append(sum(x[4] for x in bars))
    atr=sum(tr)/24
    body=b[i-1][3]-b[i-5][0]
    if not atr or abs(body)<1.5*atr or not sum(vol):return
    spike=sum(x[4] for x in b[i-5:i])*24/sum(vol)
    if spike>=2:return abs(body)/atr,(-1 if body>0 else 1),atr

def collect(cache):
    events={}
    for s in assets:
        funding(cache,s)
        bars=series(cache,s,'klines')
        marks=series(cache,s,'markPriceKlines')
        for i in range(1440,len(bars),15):
            if i%480==465:continue
            pick=signal(bars,i)
            if not pick:continue
            score,d,atr=pick
            if i not in events or (score,s)>events[i][:2]:
                events[i]=(score,s,d,atr,bars[i-1][3],bars[i+1:i+15],marks[i+1:i+15])
    return sorted(events.items())

def quote(d,anchor,atr,unit):
    raw=(anchor-d*.25*atr)/unit
    return (math.floor(raw) if d==1 else math.ceil(raw))*unit

def entry(book,d,anchor,atr,unit,maker):
    if not maker:return 0,book[0][0]
    limit=quote(d,anchor,atr,unit)
    if d*(book[0][0]-limit)<=0:return None
    for j,r in enumerate(book[:3]):
        if d*(r[2 if d==1 else 1]-limit)<=-unit*.999999:return j,limit

def close(b,m,d,p,j,stop,target,maker):
    sl=p-d*stop;tp=p+d*target
    bad,good=(2,1) if d==1 else (1,2)
    for n in range(j,len(b)):
        r=b[n]
        if d*(m[n][bad]/p-1)<=-.19:return 'liq',None
        if d*(r[bad]-sl)<=0:
            return 'stop',min(r[0],sl) if d==1 else max(r[0],sl)
        if (n>j or not maker) and d*(r[good]-tp)>=0:return 'target',tp
    return 'time',b[-1][3]

def run(events,maker,adaptive,slip=.0005,reset=False):
    cash=peak=100.;dd=fees=gross=0.
    halted=False
    counters=dict(missed=0,crossed=0,small=0,stop=0,target=0,time=0,liq=0,wins=0)
    returns={}
    for i,(_,s,d,atr,anchor,b,m) in events:
        date=day(start+(i-1440)*M)
        if reset and date not in returns:cash=peak=100.
        fill=entry(b,d,anchor,atr,tick[s],maker)
        if not fill:
            counters['missed']+=1
            level=quote(d,anchor,atr,tick[s])
            counters["crossed"]+=int(d*(b[0][0]-level)<=0)
            continue
        j,p=fill
        q=quantity(s,p,cash*.22)
        if not q:
            counters['small']+=1
            continue
        stop=max(.003*p,min(.02*p,1.5*atr)) if adaptive else .01*p
        reason,x=close(b,m,d,p,j,stop,stop*1.5,maker)
        cost=q*p*(.0002 if maker else .0005+slip)
        pnl=-q*p*.2 if x is None else q*d*(x-p)
        if x is not None:cost+=q*x*(.0005+slip)
        gross+=pnl;fees+=cost
        cash+=pnl-cost
        returns[date]=cash-100
        counters[reason]+=1
        counters['wins']+=int(pnl>cost)
        peak=max(peak,cash)
        dd=max(dd,1-cash/peak)
        if not reset and dd>=.05:
            halted=True
            break
    if reset:return dict(hits=sum(v>=50 for v in returns.values()),best=max(returns.values(),default=0))
    count=sum(counters[k] for k in ['stop','target','time','liq'])
    return dict(**counters,count=count,balance=cash,dd=dd,halted=halted,fees=fees,gross=gross)

def report(events,a,b):
    subset=[r for r in events if a<=start+(r[0]-1440)*M<b]
    rows=[]
    for maker,adaptive in [(False,False),(True,False),(False,True),(True,True)]:
        rows.append(dict(maker=maker,adaptive=adaptive,base=run(subset,maker,adaptive),
                         stress=run(subset,maker,adaptive,.001),daily=run(subset,maker,adaptive,reset=True)))
    return dict(first=day(a),last=day(b-D),days=(b-a)//D,signals=len(subset),rows=rows)

if __name__=='__main__':
    data=collect(Path(sys.argv[1]))
    periods=[report(data,start,end)]+[report(data,a,a+30*D) for a in range(start,end,30*D)]
    Path('docs/t12.json').write_text(json.dumps(periods,allow_nan=False,indent=1))
