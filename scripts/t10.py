"""Run python scripts/t10.py ../scratch/hourcache. No external ML dependencies."""
import json,math,sys
from pathlib import Path
from t8 import (assets,history,start,source,end,cut,D,H,choose,outcome,day,
                replay,fresh,quantity,sizes,report)
from t9 import aligned,compare,paired

def features(data,i,s,d):
    def change(k,n):
        b=data[k][0]
        return b[i-1][3]/b[i-1-n][3]-1
    btc=change('BTC',24)
    breadth=sum(1 if change(k,24)>0 else -1 if change(k,24)<0 else 0 for k in data)/len(data)
    panic=btc<=-.04 and breadth<=-3/7
    trend=abs(btc)>=.015 and btc*breadth>0 and abs(breadth)>=3/7
    state='panic' if panic else 'trend' if trend else 'range'
    v=data[s][2]
    ratio=v[i-1]*24/sum(v[i-25:i-1])
    x=[1,d,btc*30,d*btc*30,breadth*d,change(s,24)*d*15,change(s,1)*d*50,
       math.log(ratio),int(aligned(data,i,s,d)),int(panic),int(state=='trend')]
    return state,[min(3,max(-3,z)) for z in x]

def collect(data,first,last,base):
    days=[]
    for t in range(first,last,D):
        events=[]
        for h in (1,9,17):
            i=(t-base)//H+h
            pick=choose(data,i)
            if not pick:continue
            _,s,d=pick
            state,x=features(data,i,s,d)
            bars,marks,_=data[s]
            if not quantity(s,bars[i][0],100*sizes[0]):continue
            trades=[(s,u,*outcome(bars[i:i+6],marks[i:i+6],u)) for u in (d,-d)]
            pnl=[replay([(day(t),[trade])],sizes[0],.001,False)['balance']-100 for trade in trades]
            events.append((state,x,trades,pnl,h))
        days.append((day(t),events))
    return days

def prob(w,x):
    return 1/(1+math.exp(-sum(a*b for a,b in zip(w,x))))

def fit(days):
    samples=[e for _,events in days for e in events]
    n=len(samples)
    assert n>=100
    models=[]
    for k in (0,1):
        rows=[(x,pnl[k]) for _,x,_,pnl,_ in samples]
        pos=[y for x,y in rows if y>0]
        neg=[y for x,y in rows if y<=0]
        w=[0.]*len(rows[0][0])
        for _ in range(120):
            grad=[0]+[.05*v for v in w[1:]]
            for x,y in rows:
                error=(prob(w,x)-(y>0))/n
                for j,z in enumerate(x):grad[j]+=error*z
            w=[v-.25*g for v,g in zip(w,grad)]
        models.append(dict(w=w,win=sum(pos)/len(pos),loss=sum(neg)/len(neg),prior=len(pos)/n))
    return dict(until=days[-1][0],n=n,models=models)

def decide(model,x):
    ps=[prob(m['w'],x) for m in model['models']]
    ev=[p*m['win']+(1-p)*m['loss'] for p,m in zip(ps,model['models'])]
    return ps,ev,ev.index(max(ev)) if max(ev)>0 else 2

def evaluate(parts,a,b):
    stats={k:[0,0,0] for k in ['trend','range','panic']}
    selected=[];scores=[];baseline=[];last=None;folds=[]
    for model,days in parts:
        assert model['until']<days[0][0]
        folds.append([model['until'],model['n'],days[0][0],days[-1][0]])
        for date,events in days:
            orders=[]
            for state,x,trades,pnl,h in events:
                ps,ev,k=decide(model,x)
                stats[state][k]+=1
                if k<2:orders.append(trades[k])
                for m,p,y in zip(model['models'],ps,pnl):
                    scores.append((p-(y>0))**2)
                    baseline.append((m['prior']-(y>0))**2)
                last=[date,h,trades[0][0],trades[0][1],state,ps,ev,k]
            selected.append((date,orders))
    assert [d for d,_ in selected]==[d for d,_ in a]
    results=compare(a,b)
    results['adaptive']=compare(selected,selected)['after']
    results.update(stats=stats,folds=folds,lastSignal=last,
                   brier=sum(scores)/len(scores) if scores else None,
                   naive=sum(baseline)/len(baseline) if baseline else None)
    return results

def bundle(*args):
    return (*paired(*args),collect(*args))

def save(name,obj):
    Path('docs/'+name+'.json').write_text(json.dumps(obj,allow_nan=False,indent=1))

if __name__=='__main__':
    if len(sys.argv)==1:
        import datetime
        now=int(datetime.datetime.now(datetime.timezone.utc).timestamp()*1000)//D*D
        if now<=cut:sys.exit()
        a,b,days=fresh(cut,min(now,cut+180*D),bundle)
        save('t8-forward',report(a))
        save('t9-forward',compare(a,b))
        model=json.loads(Path('docs/t10-model.json').read_text())
        save('t10-forward',evaluate([(model,days)],a,b))
        sys.exit()
    data={}
    for s in assets:
        bars,v=history(s,Path(sys.argv[1]))
        data[s]=(bars['klines'],bars['markPriceKlines'],v)
    a,b,days=bundle(data,start,end,source)
    da,db,dec=fresh(end,cut,bundle)
    a+=da;b+=db;days+=dec
    parts=[];rows=[]
    for year in ['2024','2025','2026']:
        train=[r for r in days if r[0][:4]<year]
        select=lambda seq:[r for r in seq if r[0][:4]==year]
        part=fit(train),select(days)
        parts.append(part)
        rows.append(evaluate([part],select(a),select(b)))
    n=sum(len(d) for _,d in parts)
    save('t10',[evaluate(parts,a[-n:],b[-n:]),*rows])
    save('t10-model',fit(days))
