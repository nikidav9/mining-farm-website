from t13 import scan,pick,rules,small,json,Path,simulate,start
assert len(rules)==50 and small<=rules.keys()
normal=(100,101,99,100,1e6)
def test(row):return scan([normal]*24+[row])
up=test((100,106,99,105,2e6))
down=test((100,101,94,95,2e6))
failed=test((100,106,99,100.5,2e6))
assert up[-2:]==[1,1] and down[-2:]==[-1,-1] and failed[-2:]==[1,-1]
assert test((100,106,99,105,1e6))[-2:]==[0,0]
assert scan([normal]*23+[(100,107,99,105,2e6)]*2)[-2:]==[0,0]
assert pick({'ETH':failed},3)==('ETH',-1)
assert pick({'XRP':up},0) is None
assert pick({'ETH':up},2)==('ETH',-1)
assert simulate([(start,[('SOL',1,100,100,.1)])],0)['balance']<100
rows=json.loads(Path('docs/t13.json').read_text())
assert rows[0]['days']==sum(p['days'] for p in rows[1:])==90
for p in rows:
    for i,r in enumerate(p['rows']):
        for mode in ['base','stress']:
            b=r[mode]
            assert sum(b['counts'].values())==b['count']
            assert (b['dd']>=.05)==bool(b['halt'])
            assert abs(b['balance']-100-b['gross']+b['fees'])<1e-7
            if i==0:assert b['counts'].keys()<=small
assert json.loads(Path('docs/t13-scan.json').read_text())['signals'].keys()==rules.keys()
