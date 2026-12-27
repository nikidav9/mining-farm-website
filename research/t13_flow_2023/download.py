"""Fetch only public historical Binance USD-M market data. No keys, no orders."""
import argparse, json, gzip, datetime as dt, urllib.request,urllib.parse, math
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
H=3600000;D=24*H
START=int(dt.datetime(2023,1,1,tzinfo=dt.timezone.utc).timestamp()*1000)
END=START+360*D;WARM=START-104*H
ASSETS=('ETH','SOL','DOGE')
def get(kind,**params):
    if kind not in ('klines','fundingRate','markPriceKlines'):raise ValueError('public only')
    url='https://fapi.binance.com/fapi/v1/'+kind+'?'+urllib.parse.urlencode(params)
    with urllib.request.urlopen(url,timeout=25) as r:a=json.load(r)
    if not isinstance(a,list):raise ValueError('bad response')
    return a
def parse_bar(row,t):
    if row[0]!=t or row[6]!=t+H-1:raise ValueError('bar time')
    o,h,l,c,v,buy=map(float,(row[1],row[2],row[3],row[4],row[7],row[10]))
    if not all(map(math.isfinite,(o,h,l,c,v,buy))) or not 0<l<=min(o,c)<=max(o,c)<=h or not 0<=buy<=v:raise ValueError('bar content')
    return [o,h,l,c,v,buy]
def fetch(s):
    bars={};funding={};marks={};missing=0
    for t in range(WARM,END,1000*H):
        b=min(t+1000*H,END)
        rows=get('klines',symbol=s+'USDT',interval='1h',startTime=t,endTime=b-1,limit=(b-t)//H)
        if len(rows)!=(b-t)//H:raise ValueError('missing hours '+s)
        for i,row in enumerate(rows):bars[t+i*H]=parse_bar(row,t+i*H)
    a=START;seen=set()
    while a<END:
        rows=get('fundingRate',symbol=s+'USDT',startTime=a,endTime=END-1,limit=1000)
        if not rows:break
        last=a-1
        for row in rows:
            t=int(row['fundingTime']);v=float(row['fundingRate'])
            if row.get('markPrice') in ('',None):
                if not marks:
                    for lo in range(START,END,1000*H):
                        hi=min(lo+1000*H,END)
                        raw=get('markPriceKlines',symbol=s+'USDT',interval='1h',startTime=lo,endTime=hi-1,limit=(hi-lo)//H)
                        if len(raw)!=(hi-lo)//H:raise ValueError('missing mark bars '+s)
                        for i,r in enumerate(raw):
                            at=lo+i*H
                            if r[0]!=at or r[6]!=at+H-1:raise ValueError('mark timestamp')
                            m0=float(r[1])
                            if not math.isfinite(m0) or m0<=0:raise ValueError('mark price')
                            marks[at]=m0
                m=marks[t//H*H];missing+=1
            else:m=float(row['markPrice'])
            if not a<=t<END or t in seen or not math.isfinite(v) or not math.isfinite(m) or m<=0:raise ValueError('bad funding')
            seen.add(t);last=max(t,last);funding.setdefault(t//H*H,[]).append([t,v,m])
        a=last+1
        if len(rows)<1000:break
    f=sorted(seen)
    if not f or max([f[0]-START,END-f[-1]]+[p-q for q,p in zip(f,f[1:])])>8*H+60000:raise ValueError('funding gap '+s)
    print(s,len(bars),len(f),'mark_open_proxy',missing,flush=True)
    return s,dict(bars=bars,funding=funding,mark_open_proxy=missing)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args()
    with ThreadPoolExecutor(max_workers=3) as e: result=dict(e.map(fetch,ASSETS))
    with args.output.open('xb') as f:
        with gzip.GzipFile(fileobj=f,mode='wb',mtime=0,filename='') as g:g.write(json.dumps(result,separators=(',',':'),allow_nan=False).encode())
