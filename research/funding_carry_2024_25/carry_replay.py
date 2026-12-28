"""Public-data exploratory carry replay; no exchange account calls or orders."""
import argparse,bisect,datetime as dt,hashlib,json,math,statistics,urllib.request,urllib.parse
from pathlib import Path
D=86400000
def ms(s): return int(dt.datetime.fromisoformat(s).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
def date(t): return dt.datetime.fromtimestamp(t/1000,dt.timezone.utc).date()
WARM,START,END=map(ms,['2023-12-01','2024-01-01','2026-01-01'])
SYMS=('BTCUSDT','ETHUSDT')
def get(host,path,params):
    url=host+path+'?'+urllib.parse.urlencode(params)
    with urllib.request.urlopen(url,timeout=30) as r: return json.load(r)
def fetch():
    out={}
    for sym in SYMS:
        d={}
        for kind,host,path in [('spot','https://data-api.binance.vision','/api/v3/klines'),('perp','https://fapi.binance.com','/fapi/v1/klines')]:
            rows=get(host,path,dict(symbol=sym,interval='1d',startTime=WARM,endTime=END,limit=1000))
            assert isinstance(rows,list)
            d[kind]=rows
        rows=[];cursor=WARM
        while cursor<END:
            page=get('https://fapi.binance.com','/fapi/v1/fundingRate',dict(symbol=sym,startTime=cursor,endTime=END-1,limit=1000))
            assert isinstance(page,list) and page
            rows.extend(page); new=int(page[-1]['fundingTime'])+1;assert new>cursor
            cursor=new
            if len(page)<1000: break
        d['funding']=rows;out[sym]=d
        print(sym,'downloaded',len(d['spot']),len(d['perp']),len(rows),flush=True)
    return out
def validate(d):
    bars=[]
    for kind in ('spot','perp'):
        b={int(r[0]):tuple(map(float,r[1:5])) for r in d[kind]}
        assert len(b)==len(d[kind]) and sorted(b)==list(range(WARM,END+1,D))
        assert all(all(math.isfinite(x) and x>0 for x in vals) and vals[2]<=min(vals[0],vals[3])<=max(vals[0],vals[3])<=vals[1] for vals in b.values())
        bars.append(b)
    f=[(int(r['fundingTime']),float(r['fundingRate']),float(r['markPrice'])) for r in d['funding']]
    assert f==sorted(f) and len(set(t for t,r,p in f))==len(f)
    assert all(WARM<=t<END and math.isfinite(r) and math.isfinite(p) and p>0 and abs(r)<.1 for t,r,p in f)
    assert f[0][0]-WARM<8*3600000+60000 and END-f[-1][0]<=8*3600000+60000
    assert all(0<b[0]-a[0]<=8*3600000+60000 for a,b in zip(f,f[1:]))
    return (*bars,f)
def sleeve(d,mode,cost):
    spot,perp,f=validate(d); times=[r[0] for r in f]
    bal=200.;qty=0.;s0=p0=0.;margin=0.;fees=funding=basis=0.;entries=exits=0;days=[];ledger=[];breaches=[];cycles=[];cycle_start=0.
    def close(t,s,p):
        nonlocal bal,qty,fees,basis,exits,margin
        gain=qty*((s-s0)-(p-p0));fee=qty*(s+p)*cost
        bal+=gain-fee;basis+=gain;fees+=fee;exits+=1
        ledger.append([str(date(t)), 'close',gain,fee]);cycles.append(bal-cycle_start);qty=0.;margin=0.
    for t in range(START,END,D):
        s,_,_,sc=spot[t];p,ph,_,pc=perp[t];j=bisect.bisect_left(times,t)
        assert j>=21
        mean=statistics.mean(x[1] for x in f[j-21:j])
        assert all(x[0]<t for x in f[j-21:j])
        exited=False;entered=False
        if mode=='gated' and date(t).weekday()==0 and qty and mean<=0:
            # No positive funding at ambiguous exit boundary. Charge any negative.
            adverse=sum(qty*r*mark for ft,r,mark in f[j:bisect.bisect_left(times,t+60000)] if r<0)
            bal+=adverse;funding+=adverse;close(t,s,p);exited=True
        if not qty and not exited and ((mode=='always' and t==START) or (mode=='gated' and date(t).weekday()==0 and mean>=.0001 and p>=s)):
            cycle_start=bal;qty=bal*.4/s; s0=s;p0=p;fee=qty*(s+p)*cost
            bal-=fee;fees+=fee;margin=bal-qty*s;entries+=1;entered=True
            ledger.append([str(date(t)),'open',mean,qty,fee])
        k=bisect.bisect_left(times,t+D)
        flows=[qty*r*mark for ft,r,mark in f[j:k] if qty and (not entered or ft>=t+60000 or r<0)]
        if qty:
            conservative=margin+sum(min(0,v) for v in flows)-qty*(ph-p0)
            if conservative<=.01*qty*ph:
                breaches.append(str(date(t)))
            net=sum(flows);bal+=net;funding+=net;margin+=net
        eq=bal+qty*((sc-s0)-(pc-p0));days.append(eq)
    if qty:
        close(END,spot[END][0],perp[END][0])
        days[-1]=bal
    assert abs(bal-200-(funding+basis-fees))<1e-7 and abs(bal-200-sum(cycles))<1e-7
    return dict(final=bal,funding=funding,basis=basis,fees=fees,entries=entries,exits=exits,breaches=breaches,days=days,ledger=ledger,cycles=cycles)
def replay(data):
    out={}
    for mode in ('gated','always'):
        for name,cost in [('normal',.0015),('stress',.003)]:
            legs=[sleeve(data[s],mode,cost) for s in SYMS]
            equity=[sum(v) for v in zip(*(x['days'] for x in legs))];prev=400;peak=400;dd=0;pos=neg=flat=0
            for eq in equity:
                if eq-prev>1e-8: pos+=1
                elif prev-eq>1e-8: neg+=1
                else: flat+=1
                peak=max(peak,eq);dd=max(dd,1-eq/peak);prev=eq
            split=(ms('2025-01-01')-START)//D
            cycles=[v for x in legs for v in x['cycles']];best=max(cycles,default=0.)
            out[mode+'_'+name]=dict(best_cycle=best,pnl_without_best_cycle=equity[-1]-400-best,closed_cycles=len(cycles),final=equity[-1],pnl=equity[-1]-400,pnl_2024=equity[split-1]-400,pnl_2025=equity[-1]-equity[split-1],max_drawdown=dd,pos_days=pos,neg_days=neg,flat_days=flat,entries=sum(x['entries'] for x in legs),fees=sum(x['fees'] for x in legs),funding=sum(x['funding'] for x in legs),basis=sum(x['basis'] for x in legs),margin_breach_days=sum(len(x['breaches']) for x in legs),symbols=[{k:v for k,v in x.items() if k not in ('days','ledger','breaches')}|{'asset':s,'first_breach':next(iter(x['breaches']),None)} for x,s in zip(legs,SYMS)])
    return out
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--fetch',action='store_true');p.add_argument('--data',default='public_data.json');a=p.parse_args()
    f=Path(a.data)
    if a.fetch:
        assert not f.exists()
        x=fetch();f.write_text(json.dumps(x,separators=(',',':')))
    data=json.loads(f.read_text());result=replay(data)
    summary={'data_sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'days':(END-START)//D,'eligible_forward':False,'funding_counts':{s:len(data[s]['funding']) for s in SYMS},'results':result}
    Path('results.json').write_text(json.dumps(summary,indent=2)+'\n');print(json.dumps(summary,indent=2))
