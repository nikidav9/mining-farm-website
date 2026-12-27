"""Validate published outputs without touching the holdout or recomputing signals."""
import csv,hashlib,json,math
from pathlib import Path
from collections import defaultdict
root=Path(__file__).resolve().parents[1]/'research/t13_long'
def digest(f):return hashlib.sha256((root/f).read_bytes()).hexdigest()
assert digest('frozen.json')==(root/'opened.lock').read_text()
for f,h in json.loads((root/'frozen.json').read_text())['hashes'].items():assert digest(f)==h
for name,n in [('training',1080),('walk',720),('final',384)]:
    a=list(csv.DictReader((root/(name+'.csv')).open()))
    assert len(a)==n and len({tuple(r[k] for k in ('phase','start','end','mode','variant','hours','stop','stress')) for r in a})==n
    for r in a:
        assert abs(float(r['gross'])-sum(float(r[k]) for k in ['slip','fees','funding','net']))<1e-7
        assert 0<=float(r['dayDD'])<=float(r['dd'])+1e-9
        assert bool(r['halt'])==bool(int(r['stop']) and float(r['dd'])>=int(r['stop']))
        if name=='training':assert r['end']<'2025-09-01'
full={r['mode']:r for r in a if r['phase']=='full' and r['stop']==r['stress']=='0'}
cash=defaultdict(lambda:100.)
counts=defaultdict(int)
seen=set()
with (root/'trades.csv').open() as f:
    for t in csv.DictReader(f):
        k=t['mode'];counts[k]+=1
        key=k,t['day'],t['hour']
        assert key not in seen
        seen.add(key)
        q,p,d=map(float,[t['qty'],t['entry'],t['direction']])
        raw=q*d*(float(t['exit'])-p) if t['exit'] else -.2*q*p
        assert abs(raw-float(t['gross']))<1e-8 and q*p<=cash[k]*.22+1e-8
        cash[k]+=raw-sum(float(t[col]) for col in ['commission','slip','funding'])
        assert abs(cash[k]-float(t['equity']))<1e-7
assert len(full)==4
for k,r in full.items():assert counts[k]==int(r['count']) and abs(cash[k]-100-float(r['net']))<1e-7
print('Verified frozen inputs, 2184 scenarios and',sum(counts.values()),'simulated trades')
