from trend import *
def fixture(n):
 return {s:[[100,101,99,100] for i in range(n)] for s in assets}
def checks():
 # A stop gap must fill below the stop. Entry uses the next open.
 data=fixture(185)
 data['BTC'][179]=[100,110,99,109]
 data['BTC'][180]=[110,112,108,111]
 data['BTC'][181]=[95,96,90,92]
 a=simulation(data,0,180*step,182*step)
 assert a['n']==1 and a['trades'][0]['reason']=='gap'
 first=a['trades'][0]
 assert first['entry']==110 and first['exit']==95 and first['start']==180*step
 assert first['cost']<=500 and first['net']<0
 assert simulation(data,0,180*step,181*step,liquidate=False)['positions']['BTC']['qty']==first['qty']
 assert simulation(data,0,180*step,182*step,.0004)['trades'][0]['qty']<first['qty']
 assert not simulation(fixture(185),0,180*step,185*step)['trades']
 for s in assets:
  data[s][179]=[100,110,99,109]
  data[s][180]=[110,112,108,111]
 assert len(simulation(data,0,180*step,181*step,liquidate=False)['positions'])==2
 meta=json.loads(Path('docs/trend-results.json').read_text())
 for key in ['early','check']:
  a=meta[key]
  assert a['n']==len(a['trades'])
  assert abs(sum(t['net'] for t in a['trades'])-a['net'])<1e-6
  assert abs(sum(a['months'].values())-a['net'])<1e-6
  assert all(a['start']<=r['start']<=r['out']<a['end'] for r in a['trades'])
 print('T1 checks passed')
if __name__=='__main__':checks()

def t2_checks():
 from t2 import select
 meta=json.loads(Path('docs/t2.json').read_text())
 base=json.loads(Path('docs/trend-results.json').read_text())['check']
 rows=meta['rows']
 assert len(set(tuple(r['params']) for r in rows))==36
 pick=select(rows)
 assert pick['params']==meta['params']==[30,24,180]
 a=meta['check']
 assert pick['net']==a['net']>base['net'] and a['dd']<=base['dd']
 assert a['n']==len(a['trades']) and a['passes']
 assert abs(sum(r['net'] for r in a['trades'])-a['net'])<1e-6
 assert abs(sum(a['months'].values())-a['net'])<1e-6
 assert all(r['start']>=a['start'] and r['start']<=r['out']<a['end'] for r in a['trades'])
 # A breakout over 30 bars, with a higher high 40 bars back, belongs only to T2.
 data=fixture(184)
 data['BTC'][139][1]=114
 data['BTC'][179]=[100,110,99,109]
 data['BTC'][180]=[110,112,108,111]
 assert simulation(data,0,180*step,181*step)['n']==0
 assert simulation(data,0,180*step,181*step,params=meta['params'])['n']==1
 print('T2 checks passed')
if __name__=='__main__':t2_checks()
