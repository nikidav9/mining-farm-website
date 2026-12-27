"""Causal market-regime probe; original T13 scan/pick + matched replay."""
import argparse,datetime as dt,gzip,json,math,hashlib,importlib.util
from pathlib import Path
P=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('exit_study',(P/'repo' if (P/'repo').is_dir() else P.parents[1])/'research/t13_exit_study/study.py')
x=importlib.util.module_from_spec(spec);spec.loader.exec_module(x)
H,D=x.H,x.D
ASSETS=('ETH','SOL','DOGE')
CELLS=('orderly_cooling','orderly_accelerating','noisy_cooling','noisy_accelerating')
PERIODS=(('2022','2022-01-01','2022-12-27'),('2023','2023-01-01','2023-12-27'),('2026a','2026-03-04','2026-06-02'),('2026b','2026-06-02','2026-08-31'),('2026c','2026-08-31','2026-11-29'))
def regime(btc,t):
    cut=((t-4*H)//D)*D
    # BTC daily bar indexed by opening UTC; use only candles closed by cut.
    closes=[btc[i] for i in range(cut-61*D,cut,D)]
    if not all(math.isfinite(p) and p>0 for p in closes):raise ValueError('invalid BTC daily close')
    rets=[math.log(b/a) for a,b in zip(closes,closes[1:])]
    recent=rets[-30:];prev=rets[:-30]
    movement=sum(abs(r)for r in recent)
    er=abs(sum(recent))/movement if movement>0 else 0
    rv=math.sqrt(sum(r*r for r in recent)); prior=math.sqrt(sum(r*r for r in prev))
    label=('orderly' if er>=.30 else 'noisy')+('_cooling' if rv<=prior else '_accelerating')
    return dict(label=label,er=er,rv=rv,prior_rv=prior,cut=x.iso(cut))
def load_period(path,begin,end):
    src=json.load(gzip.open(path,'rt'));bars={};funds={};proxies={}
    for s in ASSETS:
        if 'bars' in src:
            raw=src['bars'][s];ff=src['funding'][s]
        else:
            raw=src[s]['bars'];ff=src[s]['funding'];proxies[s]=src[s].get('mark_open_proxy',0)
        rs={int(t):r[:5] for t,r in raw.items()}
        funds[s]={int(t):r for t,r in ff.items()}
        for t in range(begin-104*H,end,H):
            o,h,l,c,v=rs[t]
            if not all(map(math.isfinite,(o,h,l,c,v))) or not 0<l<=min(o,c)<=max(o,c)<=h or v<0:raise ValueError('bad OHLC')
        fs=[]
        for t,ls in funds[s].items():
            for ts,rate,mark in ls:
                if not t<=ts<t+H or not all(map(math.isfinite,(rate,mark))) or mark<=0:raise ValueError('bad funding')
                if begin<=ts<end:fs.append(ts)
        fs.sort()
        if not fs or len(set(fs))!=len(fs) or max([fs[0]-begin,end-fs[-1]]+[b-a for a,b in zip(fs,fs[1:])])>8*H+60000:raise ValueError('funding gap')
        bars[s]=rs
    return bars,funds,proxies
def candidates(bars,a,b,btc):
    rows=[]
    for t in range(a,b,4*H):
        v=x.pick({s:x.scan(x.signal_window(rs,t)) for s,rs in bars.items()},0)
        if v: rows.append((t,*v,regime(btc,t)))
    return rows
def replay(specs,bars,funds,end,stress,gate=False):
    bal=peak=100.;dd=0.;last=None;ledger=[];counts={}
    for t,s,d,context in specs:
        if gate and context['label']!='orderly_cooling':continue
        if last is not None and t-last<24*H:continue
        p=bars[s][t][0];r=x.rules[s]
        q=math.floor(.22*bal/p/r['step']+1e-10)*r['step']
        if q<r['qty'] or q*p<r['minimum'] or q<=0:continue
        p,z,rate,hold,why=x.execute(bars[s],funds[s],t,d,end,False)
        gross=q*d*(z-p);fee=q*(p+z)*.0005;slip=q*(p+z)*(.001 if stress else .0005);fund=q*rate
        net=gross-fee-slip-fund;bal+=net
        ledger.append(dict(t=x.iso(t),s=s,side=d,p=p,x=z,qty=q,hold=hold/H,reason=why,gross=gross,fees=fee,slip=slip,funding=fund,net=net,**context))
        counts[why]=counts.get(why,0)+1
        last=t;peak=max(peak,bal);dd=max(dd,1-bal/peak)
        if dd>=.05:break
    total={k:sum(v[k] for v in ledger) for k in ('gross','fees','slip','funding','net')}
    assert abs(total['net']-(bal-100))<1e-8
    result=dict(**total,count=len(ledger),dd=dd,best=max([0.]+[v['net'] for v in ledger]),wins=sum(v['net']>0 for v in ledger),counts=counts)
    # Independent reference parity for baseline AND candidate sequence.
    compare=x.replay([v[:3] for v in specs if not gate or v[3]['label']=='orderly_cooling'],bars,funds,end,False,stress)
    if result!=compare:raise AssertionError('reference replay mismatch')
    return result,ledger
def totals(windows):
    names=('base_normal','base_stress','gate_normal','gate_stress')
    out={}
    for n in names:
        rows=[w['arms'][n]for w in windows]
        out[n]={k:sum(r[k] for r in rows)for k in ('net','gross','fees','slip','funding','count','wins')}
        out[n].update(dd=max(r['dd'] for r in rows),best=max(r['best'] for r in rows),positive_windows=sum(r['net']>0 for r in rows))
        out[n]['net_minus_best']=out[n]['net']-out[n]['best']
    return out
def diagnostic(ledgers):
    out={}
    for n in ('base_normal','base_stress'):
        trades=[r for w in ledgers for r in w[n]]
        out[n]={}
        for cell in CELLS:
            c=[r for r in trades if r['label']==cell]
            out[n][cell]=dict(count=len(c),net=sum(r['net']for r in c),gross=sum(r['gross']for r in c),wins=sum(r['net']>0 for r in c))
    return out
def study(paths,btc):
    keys={'2022':[], '2023':[], '2026':[]};ledgers={k:[]for k in keys};sources={}
    for name,start,end in PERIODS:
        if name not in paths:continue
        key=name[:4];a,b=x.ms(start),x.ms(end)
        p=paths[name];bars,funds,proxy=load_period(p,a,b)
        sources[name]={'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'mark_open_proxy':proxy,'assets':ASSETS}
        for t in range(a,b,30*D):
            u=t+30*D;ss=candidates(bars,t,u,btc)
            w=dict(start=x.iso(t),end=x.iso(u),candidate_count=len(ss),regime_count={l:sum(r[3]['label']==l for r in ss)for l in CELLS},arms={})
            ls={}
            for gate in (False,True):
                for stress in (False,True):
                    n=('gate'if gate else 'base')+('_stress'if stress else '_normal')
                    w['arms'][n],ls[n]=replay(ss,bars,funds,u,stress,gate)
            keys[key].append(w);ledgers[key].append(ls)
    out={}
    for k,windows in keys.items():
        if not windows:continue
        ts=totals(windows);a=ts['gate_stress']
        good=all(ts['gate_'+s]['net']>max(0,ts['base_'+s]['net'])for s in ('normal','stress')) and a['positive_windows']>=math.ceil(len(windows)*2/3) and a['count']>=30 and a['net_minus_best']>0 and a['dd']<=ts['base_stress']['dd']
        out[k]=dict(windows=windows,totals=ts,diagnostic=diagnostic(ledgers[k]),eligible=good,ledgers=ledgers[k])
    return dict(sources=sources,years=out,eligible_all=len(out)==3 and all(a['eligible']for a in out.values()))
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--btc',type=Path,required=True);ap.add_argument('--output',type=Path,required=True)
    for name,_,_ in PERIODS:ap.add_argument('--year'+name,type=Path,required=name!='2022')
    a=ap.parse_args();paths={name:getattr(a,'year'+name)for name,_,_ in PERIODS if getattr(a,'year'+name)}
    r=study(paths,{int(t):v for t,v in json.loads(a.btc.read_text()).items()});r['btc_sha']=hashlib.sha256(a.btc.read_bytes()).hexdigest()
    with a.output.open('x')as f:json.dump(r,f,indent=2,allow_nan=False)
    print(json.dumps({'eligible_all':r['eligible_all'],'years':{k:{'totals':v['totals'],'diagnostic':v['diagnostic'],'eligible':v['eligible']}for k,v in r['years'].items()}},indent=2))
if __name__=='__main__':main()
