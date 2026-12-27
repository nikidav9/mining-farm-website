"""Read-only T13 empirical close-return tail allocation experiment."""
from pathlib import Path
import argparse,gzip,hashlib,importlib.util,json,math,statistics
spec=importlib.util.spec_from_file_location('exit_study',Path(__file__).resolve().parents[1]/'t13_exit_study'/'study.py')
x=importlib.util.module_from_spec(spec);spec.loader.exec_module(x)
H,D=x.H,x.D
H2026=('c52ab67d5bc4d5e8aeec5532811a75b2f998d931e2cbc53b97220cc56be350d6',*x.HASHES)
H2023='4e7b02439df645d2ab2d20f4de5cafb4e3f32a3cc6b6b227a9068602d5957a77'
DATES=(('2026-03-04','2026-06-02'),('2026-06-02','2026-08-31'),('2026-08-31','2026-11-29'))
def tail_fraction(closes,side):
    if side not in (-1,1) or len(closes)!=25 or not all(math.isfinite(c) and c>0 for c in closes):raise ValueError('need 25 valid closes and signed side')
    losses=sorted((max(0,-side*(b/a-1)) for a,b in zip(closes,closes[1:])),reverse=True)
    tail=statistics.mean(losses[:3])
    return min(.22,.005/(max(.02,tail)+.003))
def fraction(rows,t,side):return tail_fraction([r[3] for r in x.signal_window(rows,t)],side)
def qty(bal,p,rule,frac):
    q=math.floor(frac*bal/p/rule['step']+1e-10)*rule['step']
    return q if q>=rule['qty'] and q*p>=rule['minimum'] and q>0 else 0
def replay(specs,bars,funds,end,stress,adaptive):
    bal=peak=100.;dd=0.;last=None;ledger=[];counts={};miss=0
    for t,s,d in specs:
        if last is not None and t-last<24*H:continue
        p=bars[s][t][0];r=x.rules[s];frac=fraction(bars[s],t,d) if adaptive else .22
        q=qty(bal,p,r,frac)
        if not q:
            miss+=1;continue
        p,z,rate,hold,why=x.execute(bars[s],funds[s],t,d,end,False)
        gross=q*d*(z-p);fee=q*(p+z)*.0005;slip=q*(p+z)*(.001 if stress else .0005);fund=q*rate
        net=gross-fee-slip-fund;pre=bal;bal+=net
        unitpnl=d*(z-p)-(p+z)*(.0005+(.001 if stress else .0005))-rate
        ledger.append(dict(t=t,s=s,side=d,qty=q,frac=frac,realized_frac=q*p/pre,gross=gross,fees=fee,slip=slip,funding=fund,net=net,
                           static_base=qty(100,p,r,.22)*unitpnl,static_tail=qty(100,p,r,frac)*unitpnl))
        counts[why]=counts.get(why,0)+1;last=t;peak=max(peak,bal);dd=max(dd,1-bal/peak)
        if dd>=.05:break
    tot={k:sum(z[k] for z in ledger) for k in ('gross','fees','slip','funding','net')}
    assert abs(tot['net']-(bal-100))<1e-8
    return dict(**tot,count=len(ledger),dd=dd,best=max([0.]+[z['net'] for z in ledger]),wins=sum(z['net']>0 for z in ledger),counts=counts,miss=miss,
                avg_frac=statistics.mean([z['realized_frac'] for z in ledger]) if ledger else 0,ledger=ledger)
def summary(rows):
    ans={k:sum(r[k] for r in rows) for k in ('net','gross','fees','slip','funding','count','wins','miss')}
    ans.update(dd=max(r['dd'] for r in rows),best=max(r['best'] for r in rows),
               avg_frac=sum(r['avg_frac']*r['count'] for r in rows)/max(1,ans['count']),
               positive_windows=sum(r['net']>0 for r in rows))
    return ans
def compare_window(bars,funds,t,u,modes):
    specs=x.candidates(bars,t,u);w={'start':x.iso(t),'end':x.iso(u),'arms':{},'paired':{}}
    for adaptive in (False,True):
        for stress in (False,True):
            key=('tail' if adaptive else 'base')+('_stress' if stress else '_normal')
            rows=[replay(specs[m],bars,funds,u,stress,adaptive) for m in modes]
            w['arms'][key]={'modes':rows,'total':summary(rows)}
    for cost in ('normal','stress'):
        base=w['arms']['base_'+cost]['modes'];tail=w['arms']['tail_'+cost]['modes']
        keys=lambda r:{(z['t'],z['s'],z['side']) for z in r['ledger']}
        ls=[z for r in tail for z in r['ledger']]
        w['paired'][cost]={'overlap':sum(len(keys(a)&keys(b)) for a,b in zip(base,tail)),
                           'base_same_accepted_static':sum(z['static_base'] for z in ls),
                           'tail_same_accepted_static':sum(z['static_tail'] for z in ls)}
    return w
def cohort(windows,required):
    sums={k:summary([w['arms'][k]['total'] for w in windows]) for k in windows[0]['arms']}
    a=sums['tail_stress']; b=sums['base_stress']
    passed=all(sums['tail_'+c]['net']>max(0,sums['base_'+c]['net']) for c in ('normal','stress')) and a['positive_windows']>=required and a['count']>=30 and a['net']-a['best']>0 and a['dd']<=b['dd']
    pairs={cost:{k:sum(w['paired'][cost][k] for w in windows) for k in windows[0]['paired'][cost]} for cost in ('normal','stress')}
    return dict(total=sums,paired=pairs,eligible_forward=passed,windows=windows)
def run(paths):
    ws=[]
    for path,(a0,b0),sha in zip(paths[:3],DATES,H2026):
        a,b=x.ms(a0),x.ms(b0);bars,funds=x.load(path,a,b,sha)
        for t in range(a,b,30*D):ws.append(compare_window(bars,funds,t,t+30*D,range(4)))
    older=paths[3]
    assert hashlib.sha256(older.read_bytes()).hexdigest()==H2023
    v=json.load(gzip.open(older,'rt'));bars={s:{int(t):r[:5] for t,r in z['bars'].items()} for s,z in v.items()}
    funds={s:{int(t):r for t,r in z['funding'].items()} for s,z in v.items()};a=x.ms('2023-01-01');b=a+360*D
    for s,rows in bars.items():
        assert sorted(rows)==list(range(a-104*H,b,H))
        assert all(all(map(math.isfinite,r)) and 0<r[2]<=min(r[0],r[3])<=max(r[0],r[3])<=r[1] and r[4]>=0 for r in rows.values())
        fs=sorted([z[0] for v in funds[s].values() for z in v])
        assert len(fs)==len(set(fs))==1080 and max([fs[0]-a,b-fs[-1]]+[q-p for p,q in zip(fs,fs[1:])])<=8*H+60000
        assert all(key<=t<key+H and math.isfinite(rate) and math.isfinite(mark) and mark>0 for key,ls in funds[s].items() for t,rate,mark in ls)
    ws23=[compare_window(bars,funds,t,t+30*D,[0]) for t in range(a,b,30*D)]
    r26=json.loads((Path(__file__).resolve().parents[1]/'t13_relative_strength'/'results.json').read_text())
    r23=json.loads((Path(__file__).resolve().parents[1]/'t13_flow_2023'/'results.json').read_text())
    for ours,old in zip(ws,r26['windows']):
        assert ours['start']==old['start']
        for k in ('base_normal','base_stress'):
            for m,n in zip(ours['arms'][k]['modes'], old['arms'][k]['modes']):
                assert all(m[q]==v for q,v in n.items())
    for ours,old in zip(ws23,r23['windows']):
        assert ours['start']==old['start']
        for k in ('base_normal','base_stress'):
            assert all(ours['arms'][k]['modes'][0][q]==v for q,v in old['arms'][k].items())
    a=cohort(ws,6);b=cohort(ws23,8)
    return {'data_sha':[*H2026,H2023],'baseline_parity':True,'2026':a,'2023':b,'eligible_forward':a['eligible_forward'] and b['eligible_forward']}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('input',nargs=4,type=Path);p.add_argument('--output',required=True,type=Path);args=p.parse_args()
    r=run(args.input)
    with args.output.open('x') as f:json.dump(r,f,allow_nan=False,indent=2)
    print(json.dumps({k:{'total':r[k]['total'],'paired':r[k]['paired'],'eligible':r[k]['eligible_forward']} for k in ('2026','2023')},indent=2))
