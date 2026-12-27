from t12 import entry,close,signal,Path,json
touch=(100,101,99,100,2)
cross=(100,101.01,98.99,100,2)
for d in [1,-1]:
    assert entry([touch]*3+[cross],d,100,4,.01,True) is None
    assert entry([cross],d,100,4,.01,True)==(0,100-d)
    assert entry([(100-d*2,*cross[1:])],d,100,4,.01,True) is None
    assert close([cross],[cross],d,100,0,.5,.5,False)[0]=='stop'
    assert close([cross],[cross],d,100,0,2,.5,True)[0]=='time'
    assert close([cross,cross],[cross,cross],d,100,0,2,.5,True)[0]=='target'
gap=(97,99,96,98,1)
assert close([gap],[gap],1,100,0,1,2,False)==('stop',97)
bars=[touch]*121+[(100,106,100,105,10)]*5
assert signal(bars,126)==signal(bars+[gap],126)==(2.5,-1,2)
data=json.loads(Path('docs/t12.json').read_text())
assert data[0]['signals']==sum(p['signals'] for p in data[1:])
assert all(x['last']<y['first'] for x,y in zip(data[1:],data[2:]))
for p in data:
    for i,r in enumerate(p['rows']):
        assert r['maker']==bool(i%2) and r['adaptive']==(i>=2)
        for mode in ['base','stress']:
            x=r[mode]
            assert abs(x['gross']-x['fees']+100-x['balance'])<1e-8
            assert x['count']==sum(x[k] for k in ['stop','target','time','liq'])
            total=x['count']+x['missed']+x['small']
            assert total<=p['signals'] and (x['halted'] or total==p['signals'])
            assert x['crossed']<=x['missed']
