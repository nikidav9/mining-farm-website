"""Original T13 delay vs one-minute signal execution, replay only, public market data."""
import argparse,collections,concurrent.futures,datetime as dt,gzip,hashlib,importlib.util,json,math,sys,urllib.request,urllib.parse
from pathlib import Path
ROOT=Path(__file__).resolve().parent
H=3600000;M=60000;D=24*H
ASSETS=('ETH','SOL','DOGE')
ERAS=(('2023-01-01','2023-06-30'),('2026-06-02','2026-11-29'))
SOURCE_HASHES=('4e7b02439df645d2ab2d20f4de5cafb4e3f32a3cc6b6b227a9068602d5957a77','4cfac392a14da386a7072595c1875b2a046005aa2a501f958e9fc8be36cc6952','aba26315020b9434d61bcbdd4c8366085c33d3117e9eaab187387d29a0e23f0f')
def ms(s):return int(dt.datetime.fromisoformat(s).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
def iso(t):return dt.datetime.fromtimestamp(t/1000,dt.timezone.utc).isoformat()
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def load(paths):
    bs=[];fs=[]
    for i,p in enumerate(paths):
        if sha(p)!=SOURCE_HASHES[i]:raise ValueError('changed hourly cache '+str(p))
        a=json.load(gzip.open(p,'rt'))
        j={s:a[s]['bars'] for s in ASSETS} if i==0 else a['bars']
        k={s:a[s]['funding'] for s in ASSETS} if i==0 else a['funding']
        bs.append({s:{int(t):r[:5]for t,r in j[s].items()}for s in ASSETS})
        fs.append({s:{int(t):r for t,r in k[s].items()}for s in ASSETS})
    # source-specific windows avoid crossing source seams (including overlaps).
    return bs,fs
def agg(rows,t):
    v=[rows[t+i*H]for i in range(4)]
    return v[0][0],max(r[1]for r in v),min(r[2]for r in v),v[-1][3],sum(r[4]for r in v)
def window(rows,c):return [agg(rows,t)for t in range(c-100*H,c,4*H)]
def candidates(scanner,picker,bs):
    out=[]
    for era,(d0,d1) in enumerate(ERAS):
        a,b=ms(d0),ms(d1)
        assert b-a==180*D
        for t in range(a,b,30*D):
            end=t+30*D
            src=0 if era==0 else (1 if t<ms('2026-08-31') else 2)
            rows=bs[src];signals=[]
            for c in range(t,end-9*H+1,4*H):
                scans={s:scanner(window(rows[s],c))for s in ASSETS}
                z=picker(scans,0)
                if z:signals.append((c,*z))
            out.append(dict(era=era,src=src,start=t,end=end,signals=signals))
    return out
def parse(row,t):
    if row[0]!=t or row[6]!=t+M-1:raise ValueError('minute timestamp')
    o,h,l,c,v=map(float,(row[1],row[2],row[3],row[4],row[7]))
    if not all(map(math.isfinite,(o,h,l,c,v)))or not 0<l<=min(o,c)<=max(o,c)<=h or v<0:raise ValueError('invalid minute')
    return (o,h,l,c,v)
def validate(raw,c,hourly):
    if len(raw)!=540:raise ValueError('minute count '+str(len(raw)))
    rows=[parse(row,c+i*M)for i,row in enumerate(raw)]
    for j in range(9):
        o=rows[j*60:(j+1)*60];b=hourly[c+j*H]
        agg=(o[0][0],max(x[1]for x in o),min(x[2]for x in o),o[-1][3],sum(x[4]for x in o))
        if not all(math.isclose(a,z,rel_tol=1e-7,abs_tol=1e-7)for a,z in zip(agg,b)):raise ValueError('hour aggregate mismatch '+str((j,agg,b)))
    return rows
def get(spec,hourly,cache,cacheonly=False):
    c,s,d=spec; p=cache/f'{s}-{c}.json.gz'
    if p.exists():raw=json.load(gzip.open(p,'rt'))
    else:
        if cacheonly:raise FileNotFoundError(p)
        params=urllib.parse.urlencode(dict(symbol=s+'USDT',interval='1m',startTime=c,endTime=c+9*H-1,limit=540))
        with urllib.request.urlopen('https://fapi.binance.com/fapi/v1/klines?'+params,timeout=25)as r:raw=json.load(r)
    rows=validate(raw,c,hourly)
    if not p.exists():
        with gzip.GzipFile(str(p),'wb',mtime=0)as g:g.write(json.dumps(raw,separators=(',',':')).encode())
    return rows
def fund_schedule(funds,c):
    out=collections.defaultdict(list)
    for t in range(c,c+9*H,H):
        for ts,rate,mark in funds.get(t,[]):out[(ts-c)//M].append(rate*mark)
    return out
def execute(rows,fs,d,delay,stress,bal,rule):
    begin=1+delay*60;end=begin+240
    entry=rows[begin][0]
    # no fill modeled if no observed quote volume on first execution minute
    if rows[begin][4]<=0:return None,'no_entry_volume'
    q=math.floor(.22*bal/entry/rule['step']+1e-10)*rule['step']
    if q<rule['qty']or q*entry<rule['minimum']or q<=0:return None,'minimum'
    stop=entry*(1-.02*d);fund=0.;reason='time'
    for i in range(begin,end):
        o,h,l,c,_=rows[i]
        hit=l<=stop if d>0 else h>=stop
        for v in fs.get(i,[]):
            cost=q*d*v
            if i==begin or hit or i==end-1:cost=max(cost,0)
            fund+=cost
        if hit:
            exit_=min(o,stop)if d>0 else max(o,stop);reason='stop';break
    else:exit_=c
    gross=q*d*(exit_-entry);fees=q*(entry+exit_)*.0005;slip=q*(entry+exit_)*(.001 if stress else .0005)
    return dict(entry=entry,exit=exit_,qty=q,net=gross-fees-slip-fund,gross=gross,fees=fees,slip=slip,funding=fund,hold_minutes=i-begin+1,reason=reason),None
def replay(signals,minute,funds,rules,delay,stress,daily=False):
    bal=peak=100.;dd=0.;last=None;trades=[];skipped=collections.Counter()
    seen=set()
    for c,s,d in signals:
        # Daily diagnostic: fixed per-trade $100, first common opportunity of UTC day only.
        if daily:
            if c//D in seen:continue
            seen.add(c//D)
        if not daily and last is not None and c-last<24*H:skipped['cooldown']+=1;continue
        rows=minute.get((c,s,d))
        if rows is None:skipped['missing']+=1;continue
        v,why=execute(rows,fund_schedule(funds[s],c),d,delay,stress,100. if daily else bal,rules[s])
        if v is None:skipped[why]+=1;continue
        trades.append(dict(c=iso(c),symbol=s,side=d,**v));last=c
        bal+=v['net'];peak=max(bal,peak);dd=max(dd,1-bal/peak)
        if not daily and dd>=.05:break
    total={k:sum(x[k]for x in trades)for k in ('net','gross','fees','slip','funding')}
    if not math.isclose(bal-100,total['net'],abs_tol=1e-8):raise ValueError('ledger reconciliation')
    return dict(**total,best=max([0.]+[x['net']for x in trades]),count=len(trades),wins=sum(x['net']>0 for x in trades),dd=dd,skip=dict(skipped),trades=trades)
def run(a):
    sys.path.insert(0,str(a.repo/'scripts'))
    from t13 import scan,pick,rules
    bs,fs=load(a.hourly); windows=candidates(scan,pick,bs)
    jobs=[(w['src'],spec)for w in windows for spec in w['signals']]
    print('predeclared proposals',len(jobs),'windows',[len(w['signals'])for w in windows],flush=True)
    a.cache.mkdir(parents=True,exist_ok=True)
    def job(item):
        i,z=item
        try:return i,z,get(z,bs[i][z[1]],a.cache,a.cache_only),None
        except Exception as e:return i,z,None,str(e)
    minute={};errors=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:
        for i,z,rows,err in pool.map(job,jobs):
            if err:errors.append(dict(signal=z,error=err))
            else:minute[z]=rows
            if(len(minute)+len(errors))%15==0:print('coverage',len(minute),'/',len(jobs),'errors',len(errors),flush=True)
    for w in windows:
        w['arms']={}
        for delay in (0,4):
            for stress in (False,True):
                key=('fast' if delay==0 else 'delay')+('_stress' if stress else '_normal')
                w['arms'][key]=replay(w['signals'],minute,fs[w['src']],rules,delay,stress)
                w['arms'][key]['paired_daily_diagnostic']=replay(w['signals'],minute,fs[w['src']],rules,delay,stress,True)
    def sum_arm(key,rows,diagnostic=False):
        data=[w['arms'][key]['paired_daily_diagnostic']if diagnostic else w['arms'][key]for w in rows]
        tot={k:sum(r[k]for r in data)for k in ('net','gross','fees','slip','funding','count','wins')}
        tot.update(dd=max(r['dd']for r in data),positive_windows=sum(r['net']>0 for r in data),best=max(r['best']for r in data))
        return tot
    eras=[]
    for era in range(2):
        rows=windows[era*6:era*6+6]
        eras.append(dict(era=era,arms={k:sum_arm(k,rows)for k in rows[0]['arms']},paired_daily_diagnostic={k:sum_arm(k,rows,True)for k in rows[0]['arms']}))
    totals={k:sum_arm(k,windows)for k in windows[0]['arms']}
    good=len(errors)==0 and all(e['arms']['fast_'+k]['net']>max(0,e['arms']['delay_'+k]['net'])for e in eras for k in ('normal','stress'))and all(e['arms']['fast_stress']['positive_windows']>=4 for e in eras)and totals['fast_stress']['count']>=30 and totals['fast_stress']['net']-totals['fast_stress']['best']>0 and totals['fast_stress']['dd']<=totals['delay_stress']['dd']
    return dict(mode='paper_research',source_hourly_sha=SOURCE_HASHES,proposals=len(jobs),covered=len(minute),errors=errors,minute_rows=len(minute)*540,eras=eras,totals=totals,eligible_forward=good,windows=windows)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--repo',type=Path,required=True);p.add_argument('--hourly',type=Path,nargs=3,required=True);p.add_argument('--cache',type=Path,required=True);p.add_argument('--cache-only',action='store_true');p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    r=run(a)
    with a.output.open('x')as f:json.dump(r,f,indent=1,allow_nan=False)
    print(json.dumps({k:r[k]for k in ('proposals','covered','minute_rows','totals','eras','eligible_forward','errors')},indent=1))
