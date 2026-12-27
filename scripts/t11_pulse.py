"""Collect public OKX liquidation counts in completed 5-minute UTC bins."""
import time,json,subprocess
from pathlib import Path
from t11 import assets,step,D
path=Path('docs/t11-pulse.json')

def get(url):
    return json.loads(subprocess.check_output(['curl','-fsSL','--max-time','7',url]))

def buckets(details,now):
    # The oldest event may be at the 100-record pagination boundary.
    last=now//step*step-step
    first=(min(int(r['ts']) for r in details)//step+1)*step
    data={t:[0,0] for t in range(max(first,last-D),last,step)}
    for r in details:
        t=int(r['ts'])//step*step
        if t in data:
            data[t][['long','short'].index(r['posSide'])]+=1
    return data

def collect():
    now=int(time.time()*1000)
    out={s:{} for s in assets}
    def merge(old):
        for s in assets:
            for t,a,b in old['rows'][s]:
                if all(type(v)==int and v>=0 for v in (t,a,b)) and now-D*30<=t<now and t%step==0:
                    out[s][t]=[a,b]
    if path.exists():merge(json.loads(path.read_text()))
    try:merge(get('https://nikidav9.github.io/mining-farm-website/t11-pulse.json'))
    except (ValueError,KeyError,subprocess.SubprocessError):pass
    ok=[]
    for s in assets:
        try:
            data=get(f'https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly={s}-USDT&state=filled&limit=100')
            r=next(x for x in data['data'] if x['instId']==s+'-USDT-SWAP')
            fresh=buckets(r['details'],now)
            if fresh:
                out[s].update(fresh)
                ok.append(s)
        except (StopIteration,ValueError,KeyError,subprocess.SubprocessError):continue
    result=dict(time=now,updated=ok,rows={s:[[t,*v] for t,v in sorted(out[s].items())] for s in assets})
    path.write_text(json.dumps(result,separators=(',',':')))
    print(ok,{s:len(out[s]) for s in assets})
if __name__=='__main__':collect()
