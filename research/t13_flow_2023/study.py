"""New public-flow signal, fixed old market window. Only hypothetical replay."""
import argparse, gzip, hashlib, importlib.util, math, statistics, json
from pathlib import Path
from download import ASSETS,START,END,WARM,H,D
spec=importlib.util.spec_from_file_location('exit_study',Path(__file__).resolve().parents[1]/'t13_exit_study'/'study.py')
x=importlib.util.module_from_spec(spec);spec.loader.exec_module(x)
def aggregate(rows,t):
    v=[rows[t+i*H] for i in range(4)]
    return v[0][0],max(r[1] for r in v),min(r[2] for r in v),v[-1][3],sum(r[4] for r in v),sum(r[5] for r in v)
def window(rows,t):
    return [aggregate(rows,u) for u in range(t-104*H,t-4*H,4*H)]
def flow(rows):
    if len(rows)!=25:raise ValueError('need 25 closed 4h bars')
    prev=rows[:-1];o,h,l,c,v,buy=rows[-1]
    width=statistics.median(r[1]-r[2] for r in prev)
    volume=statistics.median(r[4] for r in prev)
    if min(width,volume,h-l,v)<=0 or h-l<2*width or v<max(1e6,1.5*volume):return None
    ratio=buy/v
    if ratio<=.4 and c>o and c>=h-.25*(h-l):d=1
    elif ratio>=.6 and c<o and c<=l+.25*(h-l):d=-1
    else:return None
    return (h-l)/width*math.sqrt(v/volume),d
def choose(data,a,b):
    base=[];new=[]
    for t in range(a,b,4*H):
        w={s:window(rows,t) for s,rows in data.items()}
        scan={s:x.scan([r[:5] for r in rows]) for s,rows in w.items()}
        z=x.pick(scan,0)
        if z:base.append((t,*z))
        options=[]
        for s,rows in w.items():
            p=flow(rows)
            if p:options.append((p[0],s,p[1]))
        if options:
            _,s,d=max(options);new.append((t,s,d))
    return base,new
def load(path):
    src=json.load(gzip.open(path,'rt'))
    if set(src)!=set(ASSETS):raise ValueError('assets')
    bars={s:{int(t):v for t,v in f['bars'].items()} for s,f in src.items()}
    funds={s:{int(t):v for t,v in f['funding'].items()} for s,f in src.items()}
    for s,rows in bars.items():
        if sorted(rows)!=list(range(WARM,END,H)):raise ValueError('coverage')
        for o,h,l,c,v,buy in rows.values():
            if not all(map(math.isfinite,(o,h,l,c,v,buy))) or not 0<l<=min(o,c)<=max(o,c)<=h or not 0<=buy<=v:raise ValueError('bad bar')
        fs=[]
        for t,ls in funds[s].items():
            for ts,rate,mark in ls:
                if not t<=ts<t+H or not math.isfinite(rate) or not math.isfinite(mark) or mark<=0:raise ValueError('bad funding')
                fs.append(ts)
        fs.sort()
        if not fs or len(set(fs))!=len(fs) or max([fs[0]-START,END-fs[-1]]+[b-a for a,b in zip(fs,fs[1:])])>8*H+60000:raise ValueError('funding gap')
    return bars,funds
def run(path):
    raw,funds=load(path);bars={s:{t:r[:5] for t,r in rows.items()} for s,rows in raw.items()}
    windows=[]
    for t in range(START,END,30*D):
        u=t+30*D;base,new=choose(raw,t,u)
        w={'start':x.iso(t),'end':x.iso(u),'signals':{'base':len(base),'flow':len(new)},'arms':{}}
        for name,seq in (('base',base),('flow',new)):
            for stress in (False,True):
                w['arms'][name+('_stress' if stress else '_normal')]=x.replay(seq,bars,funds,u,False,stress)
        windows.append(w)
    totals={}
    for key in windows[0]['arms']:
        rows=[w['arms'][key] for w in windows]
        totals[key]={k:sum(r[k] for r in rows) for k in ('net','gross','fees','slip','funding','count','wins')}
        totals[key].update(dd=max(r['dd'] for r in rows),best=max(r['best'] for r in rows),positive_windows=sum(r['net']>0 for r in rows))
    a=totals['flow_stress']
    good=all(totals['flow_'+k]['net']>max(0,totals['base_'+k]['net']) for k in ('normal','stress')) and a['positive_windows']>=8 and a['count']>=30 and a['net']-a['best']>0 and a['dd']<=totals['base_stress']['dd']
    return dict(data_sha=hashlib.sha256(path.read_bytes()).hexdigest(),data_rows={s:len(v) for s,v in raw.items()},windows=windows,totals=totals,eligible_forward=good)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('input',type=Path);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    r=run(a.input)
    with a.output.open('x') as f:json.dump(r,f,indent=2,allow_nan=False)
    print(json.dumps({'data_rows':r['data_rows'],'totals':r['totals'],'eligible_forward':r['eligible_forward'],'windows':[{k:v['net'] for k,v in w['arms'].items()} for w in r['windows']]},indent=2))
