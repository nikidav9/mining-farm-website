"""Read selected US row groups via HTTP Range. Requires pyarrow 22.0.0."""
from pathlib import Path
from tempfile import TemporaryDirectory
from datetime import date,datetime,timezone
import subprocess,hashlib,statistics,math,json
import pyarrow.parquet as pq
root='https://huggingface.co/datasets/defeatbeta/yahoo-finance-data/resolve/main/'
symbols='AAPL MSFT NVDA GOOGL AMZN HD KO WMT JNJ JPM XOM CAT'.split()
def get(name,span=None):
 opts=['--range',span] if span else []
 return subprocess.check_output(['curl','-fsSL','--retry','1','--max-filesize','16000000','--max-time','30',*opts,root+name])
def build(folder):
 spec=json.loads(get('spec.json'))
 def small(name):
  key='US/stock_'+name+'.parquet'
  b=get('data/'+key)
  assert hashlib.sha256(b).hexdigest()==spec['hashes'][key]
  (folder/name).write_bytes(b)
 small('tailing_eps')
 small('earning_calendar')
 key='US/stock_prices.parquet'
 f=spec['footer_index'][key]
 size=f['file_size']
 pos=size-f['footer_size']-8
 assert 0<pos<size<3_000_000_000
 def portion(left,right):
  b=get('data/'+key,f'{left}-{right-1}')
  assert len(b)==right-left
  return b
 footer=portion(pos,size)
 assert hashlib.sha256(footer[:-8]).hexdigest()==f['footer_sha256']
 prices=folder/'prices.parquet'
 with prices.open('wb') as out:
  out.write(b'PAR1');out.seek(pos);out.write(footer)
 doc=pq.ParquetFile(prices)
 series={s:{} for s in symbols}
 for i in range(doc.num_row_groups):
  group=doc.metadata.row_group(i)
  column=group.column(0)
  assert column.path_in_schema=='symbol'
  if any(column.statistics.min<=s<=column.statistics.max for s in symbols):
   chunks=[group.column(j) for j in range(group.num_columns)]
   offsets=[c.dictionary_page_offset or c.data_page_offset for c in chunks]
   left=min(offsets)
   right=max(o+c.total_compressed_size for o,c in zip(offsets,chunks))
   assert 4<=left<right<=pos
   with prices.open('r+b') as out:
    out.seek(left);out.write(portion(left,right))
   batch=pq.ParquetFile(prices).read_row_group(i,columns=['symbol','report_date','close','volume'])
   for s,d,p,v in zip(*(batch[name].to_pylist() for name in ['symbol','report_date','close','volume'])):
    if s in series and p and v and p>0 and v>0 and date.fromisoformat(str(d)).weekday()<5:
     series[s][str(d)]=(float(p),float(v))
 rows={}
 selections=[('symbol','in',symbols)]
 def records(key,columns):
  return pq.read_table(folder/key,columns=columns,filters=selections).to_pylist()
 all_eps=records('tailing_eps',['symbol','report_date','tailing_eps'])
 calendar=records('earning_calendar',['symbol','report_date'])
 for s in symbols:
  eps=sorted([(r['report_date'],r['tailing_eps']) for r in all_eps if r['symbol']==s and r['tailing_eps'] is not None],reverse=True)
  last=max(r['report_date'] for r in calendar if r['symbol']==s and r['report_date']<=date.today().isoformat())
  rows[s]=dict(period=str(eps[0][0]),eps=float(eps[0][1]),previous=float(eps[4][1]),report=last)
 dates=sorted(set.intersection(*(set(r) for r in series.values())))[-61:]
 assert len(dates)==61
 returns={}
 for s in symbols:
  p=[series[s][d][0] for d in dates]
  returns[s]=[math.log(b/a) for a,b in zip(p,p[1:])]
  rows[s].update(move=p[-1]/p[-21]-1,turnover=statistics.mean(math.prod(series[s][d]) for d in dates[-20:])/1e6)
 for s in symbols:
  rows[s]['corr']={k:round(statistics.correlation(returns[s],returns[k]),4) for k in symbols}
 doc.close()
 return dict(rows=rows,first=dates[0],last=dates[-1],source=spec['files'][key],created=datetime.now(timezone.utc).date().isoformat())
if __name__=='__main__':
 with TemporaryDirectory() as tmp:
  obj=build(Path(tmp))
  print(obj['last'],obj['rows']['AAPL'])
  Path('docs/stock-snapshot.json').write_text(json.dumps(obj,allow_nan=False,separators=(',',':')))
