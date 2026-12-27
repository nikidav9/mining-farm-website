import argparse, concurrent.futures, datetime as dt, gzip, json, math, urllib.parse, urllib.request
from pathlib import Path
H=14_400_000
ASSETS=("BTCUSDT","ETHUSDT")
def ms(v):return int(dt.datetime.fromisoformat(v).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
START=ms("2022-01-01")
END=ms("2024-01-01")
WARM=START-201*H
URL="https://data-api.binance.vision/api/v3/klines"
def get(symbol,a,b):
 params=urllib.parse.urlencode(dict(symbol=symbol,interval="4h",startTime=a,endTime=b-1,limit=(b-a)//H))
 with urllib.request.urlopen(URL+"?"+params,timeout=25) as r: rows=json.load(r)
 if len(rows)!=(b-a)//H:raise ValueError("missing bars")
 out=[]
 for i,x in enumerate(rows):
  t=a+i*H
  if x[0]!=t or x[6]!=t+H-1:raise ValueError("timestamp mismatch")
  o,h,l,c,v=map(float,(x[1],x[2],x[3],x[4],x[7]))
  if not all(map(math.isfinite,(o,h,l,c,v))) or not 0<l<=min(o,c)<=max(o,c)<=h or v<0:raise ValueError("invalid bar")
  out.append([t,o,h,l,c,v])
 return out
def fetch(symbol):
 out=[]
 for a in range(WARM,END,1000*H):
  out.extend(get(symbol,a,min(a+1000*H,END)))
 print(symbol,len(out),flush=True)
 return symbol,out
def main():
 p=argparse.ArgumentParser();p.add_argument("--output",required=True,type=Path);args=p.parse_args()
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: result=dict(pool.map(fetch,ASSETS))
 with args.output.open("xb") as f:
  with gzip.GzipFile(fileobj=f,mode="wb",mtime=0,filename="") as z:z.write(json.dumps(result,allow_nan=False,separators=(",",":")).encode())
if __name__=="__main__":main()
