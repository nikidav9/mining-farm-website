"""Research only: closed-bar spot reversal, no exchange actions."""
import argparse,concurrent.futures,datetime as dt,hashlib,json,math,statistics,urllib.parse,urllib.request
from pathlib import Path
H=3600000;D=24*H
def ms(s):return int(dt.datetime.fromisoformat(s).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
WARM,START,END=map(ms,('2024-12-01','2025-01-01','2026-01-01'))
SYMS=('BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT')
def fetch_symbol(sym):
    cursor=WARM;rows=[]
    while cursor<END:
        params=urllib.parse.urlencode(dict(symbol=sym,interval='1h',startTime=cursor,endTime=END-1,limit=1000))
        with urllib.request.urlopen('https://data-api.binance.vision/api/v3/klines?'+params,timeout=30) as r: page=json.load(r)
        assert isinstance(page,list) and page
        rows.extend(page);new=int(page[-1][0])+H;assert new>cursor
        cursor=new
    print(sym,len(rows),flush=True)
    return sym,rows
def fetch():
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:return dict(ex.map(fetch_symbol,SYMS))
def validate(data):
    assert set(data)==set(SYMS)
    cleaned={}
    for s,raw in data.items():
        assert len(raw)==(END-WARM)//H
        rows=[]
        for i,r in enumerate(raw):
            assert int(r[0])==WARM+i*H and int(r[6])==WARM+(i+1)*H-1
            o,h,l,c,v=map(float,r[1:6]);assert all(math.isfinite(x) for x in (o,h,l,c,v)) and 0<l<=min(o,c)<=max(o,c)<=h and v>=0
            rows.append((o,h,l,c,v))
        cleaned[s]=rows
    return cleaned
def pick(rows,rets,i):
    # i is execution index; bars [0,i) are known, bar i is future.
    b=rows['BTCUSDT']
    if b[i-1][3]<=statistics.mean(x[3] for x in b[i-24:i]):return None
    choices=[]
    for sym in SYMS[1:]:
        rr=rets[sym];prev=rr[i-49:i-1];assert len(prev)==48
        scale=statistics.stdev(prev)
        if scale<=0:continue
        shock=rr[i-1]/scale
        v=rows[sym][i-1][4]
        median=statistics.median(x[4] for x in rows[sym][i-25:i-1])
        if shock<=-3 and v>=median and median>0:choices.append((shock,sym))
    return min(choices)[1] if choices else None
def simulate(data,cost):
    rows=validate(data);rets={s:[0.]+[math.log(b[3]/a[3]) for a,b in zip(r,r[1:])] for s,r in rows.items()}
    eq=400.;peak=400.;dd=0.;gross=fees=0.;ledger=[];days=[];daily_start=400.
    for i in range((START-WARM)//H,(END-WARM)//H):
        t=WARM+i*H;s=pick(rows,rets,i)
        if s:
            o,_,_,c,_=rows[s][i];n=eq*.25;ratio=c/o
            g=n*(ratio-1);f=n*(1+ratio)*cost;net=g-f;eq+=net;gross+=g;fees+=f
            ledger.append(dict(t=t,asset=s,gross=g,cost=f,net=net,equity=eq))
        peak=max(peak,eq);dd=max(dd,1-eq/peak)
        if (t+H-START)%D==0:
            days.append(eq/daily_start-1);daily_start=eq
    assert len(days)==365 and abs(eq-400-gross+fees)<1e-8
    best=max([max(x['net'],0) for x in ledger],default=0.)
    return dict(final=eq,pnl=eq-400,gross=gross,fees=fees,trades=len(ledger),wins=sum(x['net']>0 for x in ledger),max_hour_close_drawdown=dd,best_day=max(days),worst_day=min(days),mean_day=statistics.mean(days),target_days=sum(x>=.1 for x in days),positive_days=sum(x>1e-12 for x in days),negative_days=sum(x<-1e-12 for x in days),flat_days=sum(abs(x)<=1e-12 for x in days),pnl_without_best_trade=eq-400-best,best_trade=best,ledger=ledger,days=days)
def summary(data):
    results={k:simulate(data,cost) for k,cost in [('normal',.0015),('stress',.003)]}
    s=results['stress']
    eligible=s['trades']>=30 and s['pnl']>0 and s['pnl_without_best_trade']>0
    report=dict(days=365,rows={x:len(data[x]) for x in SYMS},eligible_forward=False,passes_exploratory_screen=eligible,arms={k:{a:v for a,v in x.items() if a not in ('ledger','days')} for k,x in results.items()})
    return report,results
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--fetch',action='store_true');p.add_argument('--data',default='public_data.json');a=p.parse_args();f=Path(a.data)
    if a.fetch:
        assert not f.exists();data=fetch();f.write_text(json.dumps(data,separators=(',',':')))
    data=json.loads(f.read_text());report,replays=summary(data);report['data_sha256']=hashlib.sha256(f.read_bytes()).hexdigest()
    Path('results.json').write_text(json.dumps(report,indent=2)+'\n');Path('ledger.json').write_text(json.dumps(replays,separators=(',',':')));print(json.dumps(report,indent=2))
