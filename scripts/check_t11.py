from t11 import gate,step,Path,json,assets
from t11_pulse import buckets
assert gate(1,.1,.001,.0002) and gate(-1,-.1,.001,-.0002)
assert not gate(-1,.4,.001,.0001)
assert not gate(1,.4,.0009,0)
assert not gate(-1,-.4,.01,-.0003)
details=[dict(ts=str(t*step+1),posSide=side) for t,side in [(1,'long'),(2,'short'),(2,'long'),(4,'long'),(5,'long')]]
assert buckets(details,5*step)=={2*step:[1,1],3*step:[0,0]}
data=json.loads(Path('docs/t11.json').read_text())
assert sorted(data['coverage'])==sorted(assets)
for n,m,k in data['coverage'].values():assert 0<k<=m<=n
full,x,y=data['periods']
assert x['last']<y['first'] and x['days']+y['days']==full['days']
for j,r in enumerate(full['rows']):
    assert r['signals']==x['rows'][j]['signals']+y['rows'][j]['signals']
for p in data['periods']:
    assert p['rows'][1]['signals']<=p['rows'][0]['signals']
    for r in p['rows']:
        for k in ['base','stress','gross']:
            assert r[k]['count']<=r['signals'] and 0<=r[k]['dd']<=1
