from t3 import *
from trend_data import assets
assert phase([[0,0,0,i] for i in range(180)],180)=='up'
assert phase([[0,0,0,180-i] for i in range(180)],180)=='down'
assert phase([[0,0,0,1] for i in range(180)],180)=='flat'
assert quantity('BTC',50000,25)==0
assert quantity('ETH',2000,20)==.01
d=json.loads(Path('docs/t3.json').read_text())
assert len(set((a['x'],a['risk'],a['protect']) for a in d['scenarios']))==12
for a in d['scenarios']:
 assert a['daily']['days']==1430
 assert len(a['trades'])==a['n']
 assert abs(sum(t['net'] for t in a['trades'])-a['net'])<1e-7
 for t in a['trades']:
  assert t['out']>=t['start']>=start
  assert t['notional']>=filters[t['s']]['notional']
assert d['spot'][0]['net']==json.loads(Path('docs/trend-results.json').read_text())['check']['net']/100
assert d['spot'][1]['net']==json.loads(Path('docs/t2.json').read_text())['check']['net']/100
print('T3 tests passed')
