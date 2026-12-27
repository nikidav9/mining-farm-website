"""Continuous-equity diagnostic of frozen tail allocation — no date resets."""
from study import *
def stitch(paths):
    out={s:{} for s in x.rules};fund={s:{} for s in x.rules};prev=None
    for path,(a0,b0),sha in zip(paths,DATES,H2026):
        a,b=x.ms(a0),x.ms(b0)
        bars,fs=x.load(path,a,b,sha)
        assert prev is None or a==prev
        first=a-104*H if prev is None else a
        for s in out:
            assert not set(out[s]).intersection(range(first,b,H))
            out[s].update({t:bars[s][t] for t in range(first,b,H)})
            fund[s].update({t:ls for t,ls in fs[s].items() if a<=t<b})
        prev=b
    assert all(sorted(rows)==list(range(x.ms(DATES[0][0])-104*H,prev,H)) for rows in out.values())
    return out,fund
def diagnostic(paths):
    bars,funds=stitch(paths[:3]);a=x.ms(DATES[0][0]);b=x.ms(DATES[-1][1])
    w26=compare_window(bars,funds,a,b,range(4))
    p=paths[3];assert hashlib.sha256(p.read_bytes()).hexdigest()==H2023
    y=json.load(gzip.open(p,'rt'));a=x.ms('2023-01-01');b=a+360*D
    bars={s:{int(t):r[:5] for t,r in v['bars'].items()} for s,v in y.items()}
    funds={s:{int(t):r for t,r in v['funding'].items()} for s,v in y.items()}
    assert all(sorted(rows)==list(range(a-104*H,b,H)) for rows in bars.values())
    w23=compare_window(bars,funds,a,b,[0])
    return {'2026':w26,'2023':w23,'data_sha':[*H2026,H2023],'reset_gate_rejected':True}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('input',nargs=4,type=Path);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    r=diagnostic(a.input)
    with a.output.open('x') as f:json.dump(r,f,indent=2,allow_nan=False)
    print(json.dumps({k:{arm:val['total'] for arm,val in r[k]['arms'].items()} for k in ('2026','2023')},indent=2))
