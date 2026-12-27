"""Freeze universe by pre-period turnover. Cache public 1h futures data locally."""
from t12_data import start,end,D,day,Path,api
from concurrent.futures import ThreadPoolExecutor
import json,sys,math
H=3600000
origin=start-7*D
def fetch(cache,s,kind,a,b):
    f=cache/f'{s}-{kind}-{a}-{b}.json'
    if not f.exists():
        query=f'{kind}?symbol={s}USDT&startTime={a}&endTime={b-1}&limit=1000'
        rows=api(query+('' if kind=='fundingRate' else '&interval=1h'))
        assert rows and (kind=='fundingRate' or len(rows)==(b-a)//H),(s,kind,len(rows))
        f.write_text(json.dumps(rows))
    return json.loads(f.read_text())

def bars(rows,a):
    result=[]
    for i,r in enumerate(rows):
        assert r[0]==a+i*H and r[6]==r[0]+H-1
        o,h,l,c,v=map(float,[*r[1:5],r[7]])
        assert 0<l<=min(o,c)<=max(o,c)<=h and v>=0 and math.isfinite(h+v)
        result.append((o,h,l,c,v))
    return result

def universe(cache):
    f=cache/'ex.json'
    if not f.exists():f.write_text(json.dumps(api('exchangeInfo')))
    rules={}
    for r in sorted(json.loads(f.read_text())['symbols'],key=lambda x:(x['onboardDate'],x['symbol'])):
        if r['quoteAsset']!='USDT' or r['contractType']!='PERPETUAL' or r['status']!='TRADING' or r['onboardDate']>=origin:continue
        s=r['symbol'][:-4]
        filters={q['filterType']:q for q in r['filters']}
        minimum=float(filters['MIN_NOTIONAL']['notional'])
        if minimum>22 or s=='BTCDOM':continue
        lot=filters['MARKET_LOT_SIZE']
        rules[s]=dict(minimum=minimum,step=float(lot['stepSize']),qty=float(lot['minQty']))
        if len(rules)==70:break
    def volume(s):
        return sum(r[4] for r in bars(fetch(cache,s,'klines',origin,start),origin))
    with ThreadPoolExecutor(4) as pool:
        for s,v in zip(rules,pool.map(volume,rules)):rules[s]['volume']=v
    return dict(sorted(rules.items(),key=lambda x:-x[1]['volume'])[:50])

def load(cache,s):
    data=[]
    for kind in ['klines','markPriceKlines']:
        rows=[]
        for a in range(origin,end,1000*H):
            rows.extend(bars(fetch(cache,s,kind,a,min(a+1000*H,end)),a))
        assert len(rows)==(end-origin)//H
        data.append(rows)
    funding=fetch(cache,s,'fundingRate',start,end)
    times=[r['fundingTime'] for r in funding]
    assert times[0]-start<H and end-times[-1]<=8*H and all(0<y-x<=8*H+60000 for x,y in zip(times,times[1:])),s
    return (*data,{r['fundingTime']//H:float(r['fundingRate'])*float(r['markPrice']) for r in funding})

if __name__=='__main__':
    cache=Path(sys.argv[1]);cache.mkdir(exist_ok=True)
    path=Path('scripts/t13-universe.json')
    if not path.exists():path.write_text(json.dumps(universe(cache),indent=1))
    with ThreadPoolExecutor(4) as pool:
        for j,_ in enumerate(pool.map(lambda s:load(cache,s),json.loads(path.read_text()))):
            if j%10==9:print(j+1,flush=True)
