from t9 import aligned,assets,Path,json,compare
def sample(up):
    return {s:([(0,0,0,100)]*24+[(0,0,0,101 if s in up else 99),(0,0,0,1)],[],[]) for s in assets}
data=sample(assets[:4])
assert aligned(data,26,'DOGE',1)
assert not aligned(data,26,'BTC',1)
assert not aligned(sample(assets[1:]),26,'DOGE',1)
assert aligned(sample([]),26,'BTC',-1)
for b,_,_ in data.values():
    b[-1]=(0,0,0,200)
    b.append((0,0,0,1))
assert aligned(data,26,'DOGE',1)
day=[('2026-12-27',[])]
assert compare(day,day)['after']['base']['balance']==100
rows=json.loads(Path('docs/t9.json').read_text())
old=json.loads(Path('docs/t8.json').read_text())
for i,r in enumerate(rows):
    if i<2:
        for key in ('base','stress','daily'):
            assert r['before'][key]==old[i]['rows'][0][key]
    assert r['before']['isolated']['n']>=r['after']['isolated']['n']
    for key in ('before','after'):
        x=r[key]['isolated']
        assert x['wins']<=x['n'] and x['gross']>=x['total']
for key in ('before','after'):
    assert sum(r[key]['isolated']['n'] for r in rows[2:])==rows[0][key]['isolated']['n']
