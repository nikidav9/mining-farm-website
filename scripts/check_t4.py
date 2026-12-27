from t4 import *
assert touches([100,110,89,99],[100,105,96,100],1,95,80,108)==['stop','goal']
assert touches([100,110,89,99],[100,112,96,100],-1,105,111,90)==['liq','stop','goal']
d={s:{'klines':[[100,101,99,100]]*7} for s in assets}
assert choose(d,7) is None
d['ETH']['klines'][-1]=[100,102,97,98]
assert choose(d,7)[1:]==('ETH',-1)
d['ETH']['klines'].append([98,120,80,115])
assert choose(d,7)[1:]==('ETH',-1)
items=json.loads(Path('docs/t4.json').read_text())
assert [(a['cap'],a['x']) for a in items]==cases
for a in items:
 trades=a['trades']
 assert len({r['date'] for r in trades})==a['n']==len(trades)
 assert a['days']==1430 and len(a['months'])==47
 assert abs(sum(r['net'] for r in trades)/a['days']-a['mean'])<1e-9
 assert sum(r['net']>=50 for r in trades)==a['hits']
 assert all(r['notional']<=a['cap']*a['x']+.000001 and (r['why']!='goal' or r['net']==50) for r in trades)
 balance=peak=100
 for t in a['continuous']:
  assert balance>peak*.95
  balance+=t['net']
  peak=max(balance,peak)
  assert abs(balance-t['balance'])<1e-7
 assert abs(balance-a['balance'])<1e-7
print('T4 checks passed')
