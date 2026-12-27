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
protected=next(a for a in d['scenarios'] if a['x']==5 and a['protect'])
assert protected['crosses'][0]['stopAt']==1709654760000
assert protected['crosses'][0]['markAt']==1709668620000
assert any(t['s']=='DOGE' and t['out']==1709654400000 and t['reason']=='stop' for t in protected['trades'])

# Independent synthetic threshold tests; no network or new market data.
from unittest.mock import patch
from subprocess import CalledProcessError
import margin_data
T=1700000000000//step*step
STOP=90
LIQ=80
def series(hit=None,price=85,gap=None):
 rows=[]
 for i in range(step//60000):
  o=gap if hit==i and gap is not None else 100
  l=min(o,price) if hit==i else 100
  rows.append([T+i*60000,o,100,l,100,0,T+i*60000+59999])
 return rows
def audit(bars,marks):
 return cross_evidence('BTC',T,STOP,LIQ,bars,marks)
def exit_with(bars,marks):
 return bar_exit('BTC',T,100,70,70,STOP,LIQ,lambda *args:audit(bars,marks))
def no_lookup(*args):
 raise AssertionError('Unnecessary minute lookup')
assert bar_exit('BTC',T,100,85,90,STOP,LIQ,no_lookup)==('stop',90,None)
assert bar_exit('BTC',T,85,80,95,STOP,LIQ,no_lookup)==('stop',85,None)
assert bar_exit('BTC',T,100,95,75,STOP,LIQ,no_lookup)==('liq',80,None)
assert bar_exit('BTC',T,100,95,95,STOP,LIQ,no_lookup)==(None,None,None)
reason,fill,a=exit_with(series(5),series(8,75))
assert (reason,fill,a['order'],a['stopAt'],a['markAt'])==('stop',90,'stop_first',T+300000,T+480000)
reason,fill,a=exit_with(series(5,85,86),series(8,75))
assert (reason,fill,a['order'])==('stop',86,'stop_first')
reason,fill,a=exit_with(series(8),series(5,75))
assert (reason,fill,a['order'],a['simulatedReason'])==('liq',80,'liquidation_first','liq')
reason,fill,tie=exit_with(series(5),series(5,75))
assert (reason,fill,tie['order'],tie['simulatedReason'])==('liq',80,'same_minute','liq')
bad=series(8,75);bad[7][0]+=1
unresolved=[]
for bars,marks in ((series(5),bad),(series(5)[:-1],series(8,75)),
                   (None,None),(series(5),series()),(series(5),{})):
 reason,fill,a=exit_with(bars,marks)
 assert (reason,fill,a['order'],a['simulatedReason'])==('liq',80,'unresolved','liq')
 assert a['stopAt'] is None and a['markAt'] is None
 unresolved.append(a)
bad=series(5);bad[5][3]=float('nan')
assert exit_with(bad,series(8,75))[2]['order']=='unresolved'
with patch.object(margin_data,'api',side_effect=CalledProcessError(28,'curl')) as mock:
 reason,fill,a=bar_exit('BTC',T,100,70,70,STOP,LIQ)
 assert (reason,fill,a['order'])==('liq',80,'unresolved') and mock.call_count==1
 # Transient failed data must not be cached as a successful minute reconstruction.
 assert ('BTC',T) not in minute_cache
expected={'total':1,'stop_first':1,'liquidation_first':0,'same_minute':0,'unresolved':0}
assert cross_summary(protected['crosses'])==expected
counts=cross_summary(protected['crosses']+[tie]+unresolved)
assert counts==dict(total=7,stop_first=1,liquidation_first=0,same_minute=1,unresolved=5)
assert cross_summary([{'stopAt':T+1,'markAt':T+60000},{'stopAt':T,'markAt':T+step},
                      {'stopAt':T,'markAt':T+60000,'order':'liquidation_first'}])['unresolved']==3
for scenario in d['scenarios']:
 summary_now=cross_summary(scenario.get('crosses',[]))
 assert sum(summary_now[k] for k in ('stop_first','liquidation_first','same_minute','unresolved'))==summary_now['total']
 if 'crossSummary' in scenario:assert scenario['crossSummary']==summary_now
print('T3 frozen history + threshold-order tests passed')
