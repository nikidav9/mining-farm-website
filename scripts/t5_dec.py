from t5 import *
from margin_data import api
def extend(data,vol,until):
 for s in assets:
  for kind in ('klines','markPriceKlines'):
   rows=api(f'{kind}?symbol={s}USDT&interval=4h&startTime={end}&endTime={until-1}&limit=1000')
   assert len(rows)==(until-end)//step
   for j,r in enumerate(rows):
    assert r[0]==end+j*step and r[6]==r[0]+step-1
    data[s][kind].append(list(map(float,r[1:5])))
    if kind=='klines':vol[s].append(float(r[7]))
  rows=api(f'fundingRate?symbol={s}USDT&startTime={end}&endTime={until-1}&limit=1000')
  assert len(rows)==(until-end)//(2*step)
  data[s]['fundingRate'].extend([[r['fundingTime'],float(r['fundingRate']),float(r['markPrice'] or 0)] for r in rows])
if __name__=='__main__':
 data=json.loads(Path(sys.argv[1]).read_bytes())
 vol=json.loads(Path(sys.argv[2]).read_bytes())
 until=1798329600000
 extend(data,vol,until)
 prep=prepare(data,vol)
 p=json.loads(Path('docs/t5.json').read_text())['training']['params']
 dec=evaluate(data,prep,p,end,until)
 print(dec)
 Path('docs/t5-dec.json').write_text(json.dumps(dec,separators=(',',':')))
