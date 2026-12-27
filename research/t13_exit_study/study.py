"""Read-only historical experiment on original T13's signals; no live changes."""
from pathlib import Path
import sys,json,gzip,hashlib,math,datetime as dt,argparse
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from t13 import scan,pick,rules
H=3600000;D=24*H
HASHES=('4cfac392a14da386a7072595c1875b2a046005aa2a501f958e9fc8be36cc6952','aba26315020b9434d61bcbdd4c8366085c33d3117e9eaab187387d29a0e23f0f')
def ms(s):return int(dt.datetime.fromisoformat(s).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
def iso(t):return dt.datetime.fromtimestamp(t/1000,dt.timezone.utc).isoformat()
def load(path,a,b,sha):
    if hashlib.sha256(path.read_bytes()).hexdigest()!=sha:raise ValueError("changed input")
    j=json.load(gzip.open(path,'rt'))
    bars={s:{int(t):r for t,r in j['bars'][s].items()} for s in rules}
    funds={s:{int(t):r for t,r in j['funding'][s].items()} for s in rules}
    for s,rows in bars.items():
        for t in range(a-104*H,b,H):
            o,hi,lo,c,v=rows[t]
            if not all(map(math.isfinite,(o,hi,lo,c,v))) or not 0<lo<=min(o,c)<=max(o,c)<=hi or v<0:raise ValueError("bad OHLC")
        fs=sorted(x[0] for z in funds[s].values() for x in z if a<=x[0]<b)
        if not fs or fs[0]-a>8*H+60000 or b-fs[-1]>8*H+60000 or any(not 0<q-p<=8*H+60000 for p,q in zip(fs,fs[1:])):raise ValueError("funding gap")
        for t,fs0 in funds[s].items():
            for ts,rate,mark in fs0:
                if not t<=ts<t+H or not math.isfinite(rate) or not math.isfinite(mark) or mark<=0:raise ValueError("invalid funding")
    return bars,funds
def agg(rows,t):
    v=[rows[t+i*H] for i in range(4)]
    return v[0][0],max(x[1] for x in v),min(x[2] for x in v),v[-1][3],sum(x[4] for x in v)
def signal_window(rows,t):
    return [agg(rows,u) for u in range(t-104*H,t-4*H,4*H)]
def candidates(bars,a,b):
    out={m:[] for m in range(4)}
    for t in range(a,b,4*H):
        scans={s:scan(signal_window(rows,t)) for s,rows in bars.items()}
        for m in out:
            v=pick(scans,m)
            if v:out[m].append((t,*v))
    return out
def execute(rows,funds,entry_t,side,end,trail):
    p=rows[entry_t][0]; stop=p*(1-.02*side); best=p; fund=0.
    exit_t=min(end,entry_t+(24 if trail else 4)*H)
    why='time'
    for t in range(entry_t,exit_t,H):
        o,hi,lo,c,_=rows[t]
        hit=lo<=stop if side>0 else hi>=stop
        for ts,rate,mark in funds.get(t,[]):
            cash=side*rate*mark
            if t==entry_t or hit or t==exit_t-H:cash=max(0,cash)
            fund+=cash
        if hit:
            x=min(o,stop) if side>0 else max(o,stop)
            return p,x,fund,t+H-entry_t,'stop'
        if trail:
            best=max(best,hi) if side>0 else min(best,lo)
            if side*(best/p-1)>=.02:
                candidate=best*(1-.02*side)
                stop=max(stop,candidate) if side>0 else min(stop,candidate)
    return p,c,fund,exit_t-entry_t,why
def replay(specs,bars,funds,end,trail,stress):
    bal=peak=100.;dd=0.;last=None;ledger=[];counts={}
    for t,s,d in specs:
        if last is not None and t-last<24*H:continue
        p=bars[s][t][0];r=rules[s]
        q=math.floor(.22*bal/p/r['step']+1e-10)*r['step']
        if q<r['qty'] or q*p<r['minimum'] or q<=0:continue
        p,x,rate,hold,why=execute(bars[s],funds[s],t,d,end,trail)
        assert 0<hold<=24*H
        gross=q*d*(x-p);fee=q*(p+x)*.0005;slip=q*(p+x)*(.001 if stress else .0005);fund=q*rate
        net=gross-fee-slip-fund;bal+=net
        ledger.append(dict(t=iso(t),s=s,side=d,p=p,x=x,qty=q,hold=hold/H,reason=why,gross=gross,fees=fee,slip=slip,funding=fund,net=net))
        counts[why]=counts.get(why,0)+1
        last=t;peak=max(peak,bal);dd=max(dd,1-bal/peak)
        if dd>=.05:break
    total={k:sum(x[k] for x in ledger) for k in ('gross','fees','slip','funding','net')}
    assert abs(total['net']-(bal-100))<1e-8
    return dict(**total,count=len(ledger),dd=dd,best=max([0.]+[x['net'] for x in ledger]),wins=sum(x['net']>0 for x in ledger),counts=counts)
def study(paths):
    windows=[]
    for i,(start,end) in enumerate((('2026-06-02','2026-08-31'),('2026-08-31','2026-11-29'))):
        a,b=ms(start),ms(end);bars,funds=load(paths[i],a,b,HASHES[i])
        for t in range(a,b,30*D):
            u=t+30*D;specs=candidates(bars,t,u)
            w={'start':iso(t),'end':iso(u),'signals':{m:len(v) for m,v in specs.items()},'arms':{}}
            for trail in (False,True):
                for stress in (False,True):
                    name=('trail' if trail else 'base')+('_stress' if stress else '_normal')
                    modes=[replay(specs[m],bars,funds,u,trail,stress) for m in range(4)]
                    sums={k:sum(x[k] for x in modes) for k in ('gross','fees','slip','funding','net','count','wins')}
                    sums.update(dd=max(x['dd'] for x in modes),best=max(x['best'] for x in modes))
                    w['arms'][name]={'modes':modes,'total':sums}
            windows.append(w)
    totals={}
    for name in windows[0]['arms']:
        rows=[w['arms'][name]['total'] for w in windows]
        totals[name]={k:sum(x[k] for x in rows) for k in ('net','count','gross','fees','slip','funding')}
        totals[name].update(dd=max(x['dd'] for x in rows),best=max(x['best'] for x in rows),positive_windows=sum(x['net']>0 for x in rows))
    a=totals['trail_stress'];good=all(totals['trail_'+k]['net']>max(0,totals['base_'+k]['net']) for k in ('normal','stress')) and a['positive_windows']>=4 and a['count']>=30 and a['net']-a['best']>0 and a['dd']<=totals['base_stress']['dd']
    return dict(data_sha=HASHES,windows=windows,totals=totals,eligible_forward=good)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('input',type=Path,nargs=2);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    r=study(a.input)
    with a.output.open('x') as f:json.dump(r,f,indent=2,allow_nan=False)
    print(json.dumps({'totals':r['totals'],'eligible_forward':r['eligible_forward'],'windows':[{k:v['total']['net'] for k,v in w['arms'].items()} for w in r['windows']]},indent=2))
