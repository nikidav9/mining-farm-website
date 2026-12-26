import itertools,json,sys,hashlib
from trend import simulation,report,BASE,epoch,load,step,Path
origin=epoch('2020-11-01')
start=epoch('2023-01-01')
end=epoch('2026-12-01')
def screen(data,params):
 a=simulation(data,origin,start,end,params=params)
 b=simulation(data,origin,start,end,.0004,params=params)
 return dict(params=params,net=a['net'],stress=b['net'],dd=a['dd'],stressDD=b['dd'],n=a['n'],days=a['days'],worst=max(a['worst'],b['worst']),years=a['years'],withoutBest=a['withoutBest'],withoutTrade=a['net']-max((r['net'] for r in a['trades']),default=0))
def select(rows):
 base=next(r for r in rows if tuple(r['params'])==BASE)
 for r in rows:
  r['eligible']=r['dd']<=base['dd'] and r['stressDD']<=base['stressDD'] and r['n']>=100 and r['days']>=30 and r['worst']<.02 and min(r['withoutBest'],r['withoutTrade'])>0 and r['net']>base['net'] and r['stress']>base['stress']
  r['recent']=all(r['years'][y]>base['years'][y] for y in ['2025','2026'])
 return max((r for r in rows if r['eligible']),key=lambda r:(r['recent'],r['stress']),default=base)
def build(path):
 data=json.loads(path.read_bytes())
 baseline=json.loads(Path('docs/trend-results.json').read_text())
 assert hashlib.sha256(path.read_bytes()).hexdigest()==baseline['hash']
 assert report(data,origin,start,end)==baseline['check']
 rows=[screen(data,p) for p in itertools.product([30,60,90,120],[12,24,48],[90,180,360])]
 winner=select(rows)
 print('eligible',sum(r['eligible'] for r in rows),'winner',winner,flush=True)
 params=winner['params']
 a=report(data,origin,start,end,params=params)
 early=report(data,origin,epoch('2021-01-01'),start,params=params)
 delayed=[screen_delay(data,p) for p in [BASE,params]]
 extra=load(end-360*step,epoch('2026-12-26'))
 dec=[report(extra,end-360*step,end,epoch('2026-12-26'),params=p) for p in [BASE,params]]
 result=dict(rows=rows,params=params,check=a,early=early,delayed=delayed,dec=dec)
 print('early',early['net'],'delay',delayed,'dec',[(v['n'],v['net']) for v in dec])
 Path('docs/t2.json').write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
def screen_delay(data,p):
 a=simulation(data,origin,start,end,params=p,delay=1)
 return {k:a[k] for k in ['net','dd','n']}
if __name__=='__main__':build(Path(sys.argv[1]))
