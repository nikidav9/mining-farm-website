"""Fixed-trade-set arithmetic cost headroom. Not a simulated alternate strategy."""
import argparse,json
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('file',type=Path);a=p.parse_args()
j=json.loads(a.file.read_text())
def summarize(ws,k):
    t=[z for w in ws for z in w['arms'][k]['trades']]
    turnover=sum(z['qty']*(z['entry']+z['exit'])for z in t)
    gross=sum(z['gross']for z in t)
    funding=sum(z['funding']for z in t)
    fee=sum(z['fees']for z in t)
    return dict(count=len(t),turnover=turnover,gross_bps=(gross-funding)*1e4/turnover if turnover else None,
                max_slip_bps_at_5bp_fee=(gross-funding-fee)*1e4/turnover if turnover else None)
out={str(i):{k:summarize([w for w in j['windows'] if i==2 or w['era']==i],k)for k in ('fast_normal','delay_normal','fast_stress','delay_stress')}for i in (0,1,2)}
print(json.dumps(out,indent=2))
