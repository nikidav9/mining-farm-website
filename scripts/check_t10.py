from t10 import *
model=json.loads(Path('docs/t10-model.json').read_text())
rows=json.loads(Path('docs/t10.json').read_text())
assert model['until']==rows[0]['last']
assert rows[0]['days']==sum(r['days'] for r in rows[1:])
n=180
for r in rows[1:]:
    until,count,first,last=r['folds'][0]
    assert until<first==r['first'] and last==r['last'] and count==n
    total=sum(sum(x) for x in r['stats'].values())
    assert total==r['before']['isolated']['n']
    n+=total
    assert 0<=r['brier']<=1 and 0<=r['naive']<=1
assert n==model['n']
for change,state in [(-.06,'panic'),(.02,'trend'),(.001,'range')]:
    data={s:([(1,1,1,1)]*25+[(1,1,1,1+change)],[],[1]*26) for s in assets}
    result=features(data,26,'SOL',1)
    assert result[0]==state
    for bars,_,v in data.values():
        bars.append((9,9,9,9));v.append(99)
    assert result==features(data,26,'SOL',1)
    ps,ev,k=decide(model,result[1])
    assert all(0<=p<=1 for p in ps)
    assert (k==2)==(max(ev)<=0)
empty=[('2026-12-27',[])]
assert evaluate([(model,empty)],empty,empty)['brier'] is None
try:evaluate([(model,[('2026-12-26',[])])],empty,empty)
except AssertionError:pass
else:raise RuntimeError('Overlapping training and test dates')
