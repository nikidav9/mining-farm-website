from t6 import *
assert abs(bound([(4,2),(6,3)])-2)<1e-9
assert abs(bound([(10,9),(2,1)])-1)<1e-9
assert abs(bound([(10,9),(2,1.5)])-.85)<1e-9
d={s:{'klines':[[100,103,95,99]]*32} for s in assets}
v={s:[6000000.]*32 for s in assets}
d['SOL']['klines'][-2]=[100,101,94,100]
v['SOL'][-2]=13500000
assert candidates(d,v,31)==[(2.25,'SOL',1)]
d['SOL']['klines'][-1]=[101,155,60,80]
assert candidates(d,v,31)==[(2.25,'SOL',1)]
for name in ['t6','t6-hour']:
 a=json.loads(Path('docs/'+name+'.json').read_text())
 b=a['base']
 assert len(b['days'])==1430 and len(a['months'])==47
 assert abs(sum(row[1] for row in b['days'])+100-b['balance'])<1e-7
 assert abs(sum(t['net'] for t in b['trades'])+100-b['balance'])<1e-7
 assert all(t['entry']*t['qty']<=t['before']*.25+1e-7 for t in b['trades'])
 assert len({t['t'] for t in b['trades']})==len(b['trades'])
 if name=='t6':
  assert all(max(r[1:])<50 for r in a['benchmark']['days'])
  assert all(x<=y+1e-9 for a in a['benchmark']['audit'] for x,y in zip(a['refined'],a['raw']))
 else:
  assert all(v<=raw+1e-9 for d,v,raw in a['days'])
  assert sum(raw>=50 for d,v,raw in a['days'])==4
print('T6 tests passed')
