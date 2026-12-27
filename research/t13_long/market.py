"""No strategy evaluation. Check the raw calendar separately from returns."""
from download import root,months,rows,path,Path,sys,json,datetime
import math
def ts(d):
    return int(datetime.datetime.fromisoformat(d).replace(tzinfo=datetime.timezone.utc).timestamp()/3600)
def date(t):
    return str(datetime.datetime.fromtimestamp(t*3600,datetime.timezone.utc).date())
start,split,finish=map(ts,['2024-09-01','2025-09-01','2026-03-01'])
origin=ts('2024-08-01')
rules=json.loads((root/'lots.json').read_text())
def read(cache,s,until):
    b={};m={};f={}
    for month in months:
        if ts(month+'-01')>=until:break
        for k in (['klines'] if month==months[0] else ['klines','markPriceKlines','fundingRate']):
            file=path(cache,s,k,month)
            if not file.exists():continue
            for r in rows(file):
                t=int(r[0])//3600000
                if k=='fundingRate':
                    assert t not in f and math.isfinite(float(r[2]))
                    f[t]=float(r[2]);continue
                assert int(r[0])==t*3600000 and int(r[6])==t*3600000+3599999
                o,h,l,c,v=map(float,[*r[1:5],r[7]])
                assert 0<l<=min(o,c)<=max(o,c)<=h and v>=0 and math.isfinite(h+v),(s,t)
                if k=='klines':
                    if v>0:b[t]=(o,h,l,c,v)
                else:m[t]=(o,h,l,c)
    return b,m,f
def coverage(b,m,f,until):
    last=max(b)
    paid=sorted(t for t in f if t<=last)
    return dict(last=date(last),ceased=last<until-24,missing=sum(t not in b for t in range(start,last+1)),
        noMark=sum(t>=start and t not in m for t in b),funding=len(paid),
        maxGap=max(y-x for x,y in zip([start]+paid,paid+[last+1])))
if __name__=='__main__':
    for s in rules:
        a=coverage(*read(Path(sys.argv[1]),s,finish),finish)
        if a['ceased'] or a['missing'] or a['noMark'] or a['maxGap']>8:print(s,a,flush=True)
