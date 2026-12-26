"""Snapshot of spot order book and turnover, no account data."""
from snapshot import api
import json,time
from pathlib import Path
def radar():
 data=api('ticker/24hr')
 items=[]
 for r in data:
  name=r['symbol']
  if not name.endswith('USDT') or not name[:-4].isalnum():continue
  price,bid,ask,vol,change=map(float,[r[k] for k in ('lastPrice','bidPrice','askPrice','quoteVolume','priceChangePercent')])
  if not (0<bid<=ask and vol>0 and price>0 and abs(time.time()-r['closeTime']/1000)<120):continue
  items.append([name[:-4],price,bid,ask,vol,change,int(r['closeTime'])])
 assert len(items)>=20
 return items
if __name__=='__main__':Path('docs/radar.json').write_text(json.dumps(radar(),separators=(',',':'),allow_nan=False))
