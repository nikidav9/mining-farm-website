"""Public hourly fallback for the futures panel."""
import concurrent.futures,json,subprocess,time
from pathlib import Path
from snapshot import api

def futures(path):
 return json.loads(subprocess.check_output(['curl','-fsS','--max-time','8','https://fapi.binance.com/'+path]))

def collect(asset):
 s=asset+'USDT'
 k='klines?symbol='+s+'&interval=5m&limit=16'
 try:
  data=[api(k),futures('fapi/v1/'+k),futures('futures/data/openInterestHist?symbol='+s+'&period=5m&limit=16'),
        futures('fapi/v1/premiumIndex?symbol='+s),futures('fapi/v1/fundingRate?symbol='+s+'&limit=4'),
        futures('fapi/v1/openInterest?symbol='+s)]
  assert all(isinstance(v,list) and len(v)>0 for v in data[:3]+data[4:5])
  assert data[3]['symbol']==data[5]['symbol']==s and abs(time.time()-data[3]['time']/1000)<120
  return data
 except Exception as e:print('::warning::',s,repr(e))

if __name__=='__main__':
 assets='BTC ETH SOL BNB XRP DOGE ADA'.split()
 with concurrent.futures.ThreadPoolExecutor(4) as pool:
  results={s:v for s,v in zip(assets,pool.map(collect,assets)) if v}
 if results:
  path=Path('docs/perps.json')
  old=json.loads(path.read_text()) if path.exists() else {}
  path.write_text(json.dumps({**old,**results},separators=(',',':'),allow_nan=False))
 print('Updated',list(results))
