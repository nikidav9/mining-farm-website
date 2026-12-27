"""T13 relative strength; only past bars and public historical inputs."""
import sys, gzip, math, json, argparse, importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('exit_study',Path(__file__).resolve().parents[1]/'t13_exit_study'/'study.py')
x=importlib.util.module_from_spec(spec);spec.loader.exec_module(x)
H,D=x.H,x.D
HASHES=('c52ab67d5bc4d5e8aeec5532811a75b2f998d931e2cbc53b97220cc56be350d6',*x.HASHES)
DATES=(('2026-03-04','2026-06-02'),('2026-06-02','2026-08-31'),('2026-08-31','2026-11-29'))
def relative(asset,btc,t):
    recent=t-5*H;earlier=recent-24*H
    a,b,c,d=asset[recent][3],asset[earlier][3],btc[recent][3],btc[earlier][3]
    if not all(math.isfinite(v) and v>0 for v in (a,b,c,d)):raise ValueError('bad close')
    return math.log(a/b)-math.log(c/d)
def pass_gate(row,bars,btc):
    t,s,d=row
    return d*relative(bars[s],btc,t)>0
def run(paths):
    windows=[]
    for path,(start,end),digest in zip(paths,DATES,HASHES):
        a,b=x.ms(start),x.ms(end)
        bars,funds=x.load(path,a,b,digest)
        btc={int(t):r for t,r in json.load(gzip.open(path,'rt'))['bars']['BTC'].items()}
        for t in range(a-104*H,b,H):
            o,h,l,c,v=btc[t]
            if not all(map(math.isfinite,(o,h,l,c,v))) or not 0<l<=min(o,c)<=max(o,c)<=h or v<0:raise ValueError('bad BTC')
        for t in range(a,b,30*D):
            u=t+30*D; rows=x.candidates(bars,t,u)
            filtered={m:[z for z in seq if pass_gate(z,bars,btc)] for m,seq in rows.items()}
            w={'start':x.iso(t),'end':x.iso(u),'signals':{m:len(v) for m,v in rows.items()},'eligible':{m:len(v) for m,v in filtered.items()},'arms':{}}
            for gate in (False,True):
                for stress in (False,True):
                    key=('relative' if gate else 'base')+('_stress' if stress else '_normal')
                    work=filtered if gate else rows
                    modes=[x.replay(work[m],bars,funds,u,False,stress) for m in range(4)]
                    total={k:sum(v[k] for v in modes) for k in ('net','count','gross','fees','slip','funding','wins')}
                    total.update(dd=max(v['dd'] for v in modes),best=max(v['best'] for v in modes))
                    w['arms'][key]={'modes':modes,'total':total}
            windows.append(w)
    totals={}
    for key in windows[0]['arms']:
        r=[w['arms'][key]['total'] for w in windows]
        totals[key]={k:sum(v[k] for v in r) for k in ('net','count','gross','fees','slip','funding','wins')}
        totals[key].update(dd=max(v['dd'] for v in r),best=max(v['best'] for v in r),positive_windows=sum(v['net']>0 for v in r))
    a=totals['relative_stress']
    good=all(totals['relative_'+k]['net']>max(0,totals['base_'+k]['net']) for k in ('normal','stress')) and a['positive_windows']>=6 and a['count']>=30 and a['net']-a['best']>0 and a['dd']<=totals['base_stress']['dd']
    # Verify shared six baseline windows are exactly the already-published exit study.
    old=json.loads((Path(__file__).resolve().parents[1]/'t13_exit_study'/'results.json').read_text())
    for fresh,prior in zip(windows[3:],old['windows']):
        assert fresh['start']==prior['start']
        for key in ('base_normal','base_stress'):
            assert fresh['arms'][key]['modes']==prior['arms'][key]['modes']
    return dict(data_sha=HASHES,windows=windows,totals=totals,baseline_parity=True,eligible_forward=good)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('input',nargs=3,type=Path);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    r=run(a.input)
    with a.output.open('x') as f:json.dump(r,f,indent=2,allow_nan=False)
    print(json.dumps({'totals':r['totals'],'eligible_forward':r['eligible_forward'],'windows':[{k:v['total']['net'] for k,v in w['arms'].items()} for w in r['windows']]},indent=2))
