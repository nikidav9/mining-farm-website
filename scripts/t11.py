"""python scripts/t11.py cache-directory"""
from t8 import outcome,replay,day,D,sizes
from margin_data import api
from trend_data import epoch
from pathlib import Path
import csv,io,zipfile,datetime,json,sys,subprocess,concurrent.futures,math
assets=['ETH','SOL','DOGE']
step=300000
start=epoch('2026-11-27')
end=epoch('2026-12-27')

def candles(cache,s,kind):
    rows=[]
    for t in range(start-D,end,1000*step):
        f=cache/f'{s}-{kind}-{t}.json'
        if not f.exists():
            data=api(f'{kind}?symbol={s}USDT&interval=5m&startTime={t}&endTime={end-1}&limit=1000')
            assert len(data)==min(1000,(end-t)//step)
            f.write_text(json.dumps(data))
        rows.extend(json.loads(f.read_text()))
    result={}
    for i,r in enumerate(rows):
        assert r[0]==start-D+i*step and r[6]==r[0]+step-1
        o,h,l,c=map(float,r[1:5])
        assert 0<l<=min(c,o)<=max(c,o)<=h
        result[r[0]]=(o,h,l,c,float(r[7]))
    return result

def rates(cache,s):
    f=cache/f'{s}-rates.json'
    if not f.exists():
        f.write_text(json.dumps(api(f'fundingRate?symbol={s}USDT&startTime={start-D}&endTime={end-1}&limit=1000')))
    rows=json.loads(f.read_text())
    assert [r['fundingTime']//step for r in rows]==list(range((start-D)//step,end//step,96))
    return {r['fundingTime']//step*step:float(r['fundingRate']) for r in rows}

def archive(cache,s,k,t):
    f=cache/f'{s}USDT-{k}-{day(t)}.zip'
    if not f.exists():
        subprocess.run(['curl','-fsSL','--max-time','15',f'https://data.binance.vision/data/futures/um/daily/{k}/{s}USDT/{f.name}','-o',str(f)],check=True)
    with zipfile.ZipFile(f) as z:
        rows=csv.reader(io.TextIOWrapper(z.open(z.namelist()[0])))
        next(rows)
        yield from rows

def stamp(text):
    return int(datetime.datetime.fromisoformat(text).replace(tzinfo=datetime.timezone.utc).timestamp()*1000)

def load(cache,s):
    return candles(cache,s,'klines'),candles(cache,s,'markPriceKlines'),rates(cache,s)

def gate(direction,imbalance,oi,rate):
    return direction*imbalance>=.1 and oi>=.001 and direction*rate<=.0002

def study(cache,s):
    bars,marks,funding=load(cache,s)
    events={}
    counts=[0,0,0]
    for date in range(start,end,D):
        oi={stamp(r[0]):float(r[2]) for r in archive(cache,s,'metrics',date) if r[1]==s+'USDT' and float(r[2])>0}
        book={}
        for r in archive(cache,s,'bookDepth',date):
            if abs(float(r[1]))==.2:
                book.setdefault(stamp(r[0]),{})[float(r[1])]=float(r[3])
        # Keep one complete snapshot strictly before each quarter hour.
        depths={}
        for ts,v in sorted(book.items()):
            t=(ts//(3*step)+1)*3*step
            if t-ts<=60000 and len(v)==2 and min(v.values())>0:
                depths[t]=(v[-.2]-v[.2])/(v[-.2]+v[.2])
        for t in range(date+6*step,date+D-3*step,3*step):
            if (t//step)%96>=92:continue
            counts[0]+=1
            if t not in depths or t-step not in oi or t-4*step not in oi:continue
            counts[1]+=1
            o,_,_,c,volume=bars[t-step]
            avg=sum(bars[t-j*step][4] for j in range(2,26))/24
            if avg<=0 or volume<2*avg or o==c:continue
            counts[2]+=1
            d=1 if c>o else -1
            change=oi[t-step]/oi[t-4*step]-1
            rate=funding[(t-step)//(96*step)*(96*step)]
            p,x=outcome(*[[b[t+j*step][:4] for j in (1,2,3)] for b in (bars,marks)],d)
            events[t]=(volume/avg,s,(s,d,p,x),gate(d,depths[t],change,rate))
    return events,counts

def summarize(rows,begin,finish):
    trials=[[],[]]
    for date in range(begin,finish,D):
        entries=[[],[]]
        for t in range(date,date+D,3*step):
            candidates=[r[t] for r in rows if t in r]
            if candidates:
                _,_,trade,passed=max(candidates)
                entries[0].append(trade)
                if passed:entries[1].append(trade)
        for k in range(2):trials[k].append((day(date),entries[k]))
    return dict(first=day(begin),last=day(finish-D),days=(finish-begin)//D,rows=[
        dict(signals=sum(len(v) for _,v in days),gross=replay(days,sizes[0],0,False),base=replay(days,sizes[0],.001,False),
             stress=replay(days,sizes[0],.0015,False),daily=replay(days,sizes[0],.001,True)) for days in trials])

if __name__=='__main__':
    cache=Path(sys.argv[1]);cache.mkdir(exist_ok=True)
    data=[study(cache,s) for s in assets]
    split=end-10*D
    result=dict(coverage=dict(zip(assets,[x[1] for x in data])),periods=[
        summarize([x[0] for x in data],a,b) for a,b in [(start,end),(start,split),(split,end)]])
    Path('docs/t11.json').write_text(json.dumps(result,indent=1,allow_nan=False))
