import sys,importlib.util,datetime as dt,json,gzip,math,urllib.request,urllib.parse
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
spec=importlib.util.spec_from_file_location('download',(Path(__file__).resolve().parent/'repo' if (Path(__file__).resolve().parent/'repo').is_dir() else Path(__file__).resolve().parent.parents[1])/'research/t13_flow_2023/download.py')
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
D=d.D;H=d.H
def ms(a):return int(dt.datetime.fromisoformat(a).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
def btc_daily():
    all_data={}
    for a,b in ((ms('2021-10-01'),ms('2023-12-27')),(ms('2025-12-01'),ms('2026-11-29'))):
        for start in range(a,b,800*D):
            end=min(b,start+800*D)
            rows=d.get('klines',symbol='BTCUSDT',interval='1d',startTime=start,endTime=end-1,limit=(end-start)//D)
            if len(rows)!=(end-start)//D:raise ValueError('BTC daily gap')
            for i,row in enumerate(rows):
                t=start+i*D;o,hi,lo,c=map(float,row[1:5])
                if row[0]!=t or row[6]!=t+D-1 or not all(map(math.isfinite,(o,hi,lo,c))) or not 0<lo<=min(o,c)<=max(o,c)<=hi:raise ValueError('BTC bad row')
                all_data[t]=c
    Path('btc_daily.json').write_text(json.dumps(all_data,separators=(',',':')))
    print('BTC days',len(all_data),flush=True)
def get_2022():
    d.START=ms('2022-01-01');d.END=d.START+360*D;d.WARM=d.START-104*H
    with ThreadPoolExecutor(max_workers=3) as p:result=dict(p.map(d.fetch,d.ASSETS))
    with Path('market-2022.json.gz').open('xb') as f:
        with gzip.GzipFile(fileobj=f,mode='wb',mtime=0,filename='') as z:z.write(json.dumps(result,separators=(',',':'),allow_nan=False).encode())
if __name__=='__main__':
    btc_daily()
    get_2022()
