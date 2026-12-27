const {execFileSync}=require('node:child_process')
execFileSync('python3',['-c',`
from study import *
assert json.loads((root/'frozen.json').read_text())['hashes']==fingerprint()
assert len(rules)==50 and set(rules)==set(json.loads((root/'universe.json').read_text()))
t=start+1
bars={t:(100,101,99.91,100,10000)}
mark={t:(100,101,99.91,100)}
assert execution('SOL',1,t,1,bars,mark,{},True)=='miss'
bars[t]=(100,101,99.85,100,10000)
assert execution('SOL',1,t,1,bars,mark,{},True)[2]==99.9
assert execution('SOL',1,t,1,{},mark,{},False)=='gap'
assert execution('SOL',1,t,1,bars,mark,{t:-.001},False)[4]==0
assert execution('SOL',1,t,1,bars,mark,{t:.001},False)[4]==.1
bars[t]=(100,101,97,100,10000)
assert execution('SOL',1,t,1,bars,mark,{},False)[3]==98
m={'1':.005,'-1':None}
seq=[(t+i,1,('SOL',1,100,98,0,'stop'),'miss') for i in range(40)]
def trial(v,stop=0):return simulate(seq,start,start+72,1,v,m,stop)
assert trial('edge')['count']==trial('maker')['count']==0
assert trial('base')['count']==40 and trial('base',.05)['count']<trial('base',.1)['count']<40
assert trial('sparse')['count']==2
assert all(len(list(csv.DictReader(open(root/f))))==n for f,n in [('walk.csv',720),('training.csv',1080)])
print('Preflight OK')
`],{cwd:__dirname,stdio:'inherit'})
