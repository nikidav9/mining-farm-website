from pathlib import Path
import csv,json
path=Path('research/t13_long')
data=[]
for name in ['training','walk','final']:
    with (path/(name+'.csv')).open() as f:
        for r in csv.DictReader(f):
            data.append([r['phase']+r['end'] if name=='training' else r['phase'],int(r['mode']),int(r['hours']),r['variant'],int(r['stop']),int(r['stress']),*[round(float(r[k]),5) if r[k] else None for k in 'net dd sharpe count gross fees slip funding misses gaps small filtered liq wins dayDD'.split()],r['halt']])
report=Path('scripts/long-template.html').read_text().replace('/*DATA*/',json.dumps(data,separators=(',',':')))
Path('docs/t13-long.html').write_text(report)
