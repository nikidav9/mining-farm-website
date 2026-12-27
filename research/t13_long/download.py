"""Fetch Binance Vision UM archives. No strategy evaluation."""
from pathlib import Path
import csv,io,zipfile,sys,json,subprocess,concurrent.futures,datetime
root=Path(__file__).resolve().parent
months=[f'{i//12}-{i%12+1:02d}' for i in range(2024*12+7,2026*12+2)]
def path(cache,s,k,m):
    if k=='klines' and m=='2024-08':return cache/f'{s}-{m}.zip'
    return cache/f'{s}-{m}-{k}.zip'
def fetch(cache,s,k,m):
    f=path(cache,s,k,m)
    if f.exists():return True
    p=f'{s}USDT'
    suffix='' if k=='fundingRate' else '1h/'
    url=f'https://data.binance.vision/data/futures/um/monthly/{k}/{p}/{suffix}{p}-'+('1h-' if suffix else 'fundingRate-')+m+'.zip'
    tmp=f.with_suffix('.tmp')
    res=subprocess.run(['curl','-sSL','--retry','2','--max-time','20','-w','%{http_code}',url,'-o',str(tmp)],capture_output=True)
    if res.stdout==b'404':tmp.unlink(missing_ok=True);return False
    if res.returncode or res.stdout!=b'200':raise RuntimeError((url,res.stdout))
    with zipfile.ZipFile(tmp) as z:assert not z.testzip()
    tmp.replace(f);return True
def rows(f):
    with zipfile.ZipFile(f) as z:
        for r in csv.reader(io.TextIOWrapper(z.open(z.namelist()[0]))):
            if r[0].isdigit():yield r
def universe(cache):
    rank={}
    for s in (root/'pool.txt').read_text().split():
        f=path(cache,s,'klines',months[0])
        if not f.exists():continue
        a=list(rows(f))
        if len(a)==744 and all(int(r[0])==1722470400000+i*3600000 for i,r in enumerate(a)):
            rank[s]=sum(float(r[7]) for r in a[-168:])
    return dict(sorted(rank.items(),key=lambda p:-p[1])[:50])
if __name__=='__main__':
    cache=Path(sys.argv[1]);cache.mkdir(parents=True,exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(10) as pool:
        def run(args):return fetch(cache,*args)
        list(pool.map(run,[(s,'klines',months[0]) for s in (root/'pool.txt').read_text().split()]))
        symbols=universe(cache);assert len(symbols)==50
        (root/'universe.json').write_text(json.dumps(symbols,indent=1))
        jobs=[(s,k,m) for m in months[1:] for s in symbols for k in ('klines','markPriceKlines','fundingRate')]
        for j,r in enumerate(pool.map(run,jobs)):
            if j%300==0:print(j,flush=True)
