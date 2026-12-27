from t8 import *
bar=(100,101,99,100)
assert outcome([bar,(96,99,95,98)],[bar,bar],1)==(100,96)
assert outcome([(100,104,99,100)],[bar],-1)==(100,102)
assert outcome([(100,101,79,90)],[(100,101,79,90)],1)==(100,None)
bars=[bar]*24+[(100,103,99,102)]
data={'SOL':(bars,[],[1e7]*24+[2e7])}
assert choose(data,25)==(2,'SOL',1)
bars.append((1,1,1,1))
assert choose(data,25)==(2,'SOL',1)
days=[('d',[('SOL',1,100,112)]),('e',[])]
assert replay(days,4.95,.001,True)['hits']==1
assert abs(replay(days,.22,.001,False)['balance']-(100+.22*(12-.212)))<1e-9
for r in json.loads(Path('docs/t8.json').read_text()):
    assert len(r['rows'])==4
    assert r['days']==(datetime.date.fromisoformat(r['last'])-datetime.date.fromisoformat(r['first'])).days+1
    for row,size in zip(r['rows'],sizes):
        assert row['size']==size
        assert 0<=row['daily']['hits']<=row['daily']['green']<=r['days']
        for k in ['base','stress']:
            assert 0<=row[k]['dd']<=1 and row[k]['balance']>=0
