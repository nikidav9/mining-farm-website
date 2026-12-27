"""Download closed one-minute USDT perpetual and mark bars into a local cache."""
from t11 import assets,end,D,day,api
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import csv,io,json,subprocess,sys,zipfile,math
M=60000
start=end-90*D
dates=['2026-09','2026-10','2026-11']+[f'2026-12-{j:02d}' for j in range(1,27)]
def archive(cache,s,k,date):
    folder='daily' if len(date)==10 else 'monthly'
    name=f'{s}USDT-1m-{date}.zip'
    f=cache/(k+'-'+name)
    if not f.exists():
        url=f'https://data.binance.vision/data/futures/um/{folder}/{k}/{s}USDT/1m/{name}'
        tmp=f.with_suffix('.tmp')
        subprocess.run(['curl','-fsSL','--retry','2','--max-time','25',url,'-o',str(tmp)],check=True)
        with zipfile.ZipFile(tmp) as z:assert z.testzip() is None
        tmp.replace(f)
    return f

def series(cache,s,k):
    first=start-D
    out=[]
    for date in dates:
        with zipfile.ZipFile(archive(cache,s,k,date)) as z:
            for r in csv.reader(io.TextIOWrapper(z.open(z.namelist()[0]))):
                if r[0]=='open_time' or int(r[0])<first:continue
                t=int(r[0])
                assert t==first+len(out)*M and int(r[6])==t+M-1,(s,k,t,len(out))
                o,h,l,c,v=map(float,[*r[1:5],r[7]])
                assert 0<l<=min(o,c)<=max(o,c)<=h and v>=0 and math.isfinite(h+v)
                out.append((o,h,l,c,v))
    assert len(out)==91*1440
    return out

def funding(cache,s):
    f=cache/(s+'-funding.json')
    if not f.exists():
        f.write_text(json.dumps(api(f'fundingRate?symbol={s}USDT&startTime={start}&endTime={end-1}&limit=1000')))
    assert [r['fundingTime']//M for r in json.loads(f.read_text())]==list(range(start//M,end//M,480))
if __name__=='__main__':
    cache=Path(sys.argv[1]);cache.mkdir(exist_ok=True)
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(lambda a:archive(cache,*a),[(s,k,d) for s in assets for k in ['klines','markPriceKlines'] for d in dates]))
    for s in assets:funding(cache,s)
