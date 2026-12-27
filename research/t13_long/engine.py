from market import *
import statistics,collections,itertools
sys.path.insert(0,str(root.parents[1]/'scripts'))
from t13 import scan,pick
intervals=(1,4,24)
variants=('base','sparse','edge','maker','combo')
modes=range(4)
def aggregate(b,t,h):
    a=[b.get(i) for i in range(t,t+h)]
    if not all(a):return None
    return a[0][0],max(x[1] for x in a),min(x[2] for x in a),a[-1][3],sum(x[4] for x in a)

def execution(s,d,t,h,b,m,f,maker):
    # Only after ranking. A missing bar never causes selection of the runner-up.
    if t not in b:return 'gap'
    p=b[t][0]
    if maker:
        tick=rules[s][3]
        raw=p*(1-.001*d)/tick
        p=(math.floor(raw) if d>0 else math.ceil(raw))*tick
        if d*(b[t][2 if d>0 else 1]/p-1)>-.0002:return 'miss'
    stop=p*(1-d*.02)
    funding=0
    for j in range(t,t+h):
        if j not in b or j not in m:return 'gap'
        o,high,low,x,_=b[j]
        charge=d*f.get(j,0)*m[j][0]
        funding+=max(charge,0) if j==t else charge
        if d*(m[j][2 if d>0 else 1]/p-1)<=-.19:
            return (s,d,p,None,funding,'liq')
        if d*((low if d>0 else high)-stop)<=0:
            x=min(stop,o) if d>0 else max(stop,o)
            return (s,d,p,x,funding,'stop')
    return (s,d,p,x,funding,'time')

def events(cache,begin,until):
    data={s:read(cache,s,until) for s in rules}
    info={s:coverage(*v,until) for s,v in data.items()}
    assert all(x['maxGap']<=8 and x['noMark']==0 for x in info.values())
    result={}
    for h in intervals:
        agg={s:[aggregate(v[0],t,h) for t in range(begin-26*h,until,h)] for s,v in data.items()}
        for k in modes:result[k,h]=[]
        for i,t in enumerate(range(begin,until,h)):
            if h==1 and t%4==0:continue
            signals={}
            for s,a in agg.items():
                window=a[i:i+25]
                if all(window):signals[s]=scan(window)
            for k in modes:
                chosen=pick(signals,k)
                if chosen:
                    s,d=chosen
                    result[k,h].append((t,d,*[execution(s,d,t,h,*data[s],maker) for maker in (False,True)]))
    return result,info

def projection(seq):
    a={1:[],-1:[]}
    for _,d,trade,_ in seq:
        if isinstance(trade,str):continue
        _,_,p,x,_,_=trade
        a[d].append(d*(x/p-1) if x is not None else -.2)
    return {str(d):sum(v)/len(v) if len(v)>=20 else None for d,v in a.items()}

def metrics(curve):
    returns=[y/x-1 for x,y in zip(curve,curve[1:])]
    sd=statistics.stdev(returns)
    peak=100.;dd=0
    for v in curve:
        peak=max(peak,v);dd=max(dd,1-v/peak)
    return dict(net=curve[-1]-100,sharpe=statistics.mean(returns)*math.sqrt(365)/sd if sd else None,dayDD=dd*100)

def simulate(seq,begin,until,h,variant,model,limit=0,stress=False,log=None):
    maker=variant in ('maker','combo')
    slip=.001 if stress else .0005
    threshold=3*((.0002 if maker else .0005+slip)+.0005+slip+.0001*math.ceil(h/8))
    # Decision is frozen at normal costs, stress changes execution costs only.
    if stress:threshold=3*((.0002 if maker else .001)+.001+.0001*math.ceil(h/8))
    cash=peak=100.;dd=gross=fees=impact=funding=0.
    count=wins=liq=gap=miss=small=filtered=0
    last=begin-24;halt='';daily={};names=set()
    for t,d,market,passive in seq:
        if not begin<=t<until:continue
        if variant in ('sparse','combo') and t-last<24:
            filtered+=1;continue
        if variant in ('edge','combo') and (model[str(d)] or 0)<threshold:
            filtered+=1;continue
        trade=passive if maker else market
        if trade=='miss':miss+=1;continue
        if trade=='gap':gap+=1;continue
        s,d,p,x,rate,why=trade
        step,minimum,amount,_=rules[s]
        q=math.floor(.22*cash/p/step+1e-10)*step
        if q<minimum or p*q<amount:small+=1;continue
        raw=q*d*(x-p) if x is not None else -.2*q*p
        fee=q*(p*(.0002 if maker else .0005)+(x or 0)*.0005)
        sl=q*((0 if maker else p)+(x or 0))*slip
        f=q*rate
        profit=raw-fee-sl-f
        gross+=raw;fees+=fee;impact+=sl;funding+=f
        cash+=profit;last=t;daily[t//24]=cash;names.add(s)
        count+=1;wins+=int(profit>0);liq+=int(x is None)
        peak=max(peak,cash);dd=max(dd,1-cash/peak)
        if log is not None:log.append([date(t),t%24,s,d,q,p,x,why,raw,fee,sl,f,cash])
        if limit and dd>=limit:
            halt=date(t);break
    curve=[100.]
    for j in range(begin//24,until//24):curve.append(daily.get(j,curve[-1]))
    assert abs(cash-100-gross+fees+impact+funding)<1e-7
    return dict(**metrics(curve),dd=dd*100,count=count,wins=wins,liq=liq,assets=len(names),gross=gross,fees=fees,slip=impact,funding=funding,
                misses=miss,gaps=gap,small=small,filtered=filtered,halt=halt)

def benchmark(cache,begin,until):
    daily=[r for r in json.loads((cache/'btc.json').read_text()) if begin<=r[0]//3600000<until]
    assert len(daily)==(until-begin)//24 and all(r[0]==(begin+i*24)*3600000 for i,r in enumerate(daily))
    curve=[100]+[100*float(r[4])/float(daily[0][1])/1.0015 for r in daily]
    curve[-1]*=.9985
    return {'BTC':metrics(curve),'USDT':metrics([100.]*len(curve))}
