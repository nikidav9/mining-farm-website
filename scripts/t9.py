"""Historical comparison: python scripts/t9.py ../scratch/hourcache
No arguments: one shared public data fetch for both forward reports."""
from pathlib import Path
import json,sys,datetime
from t8 import (signals,report,fresh,replay,history,assets,start,end,source,
                cut,D,quantity,sizes)

def aligned(data,i,s,d):
    # Exclude both the breakout asset and the signal hour.
    votes=0
    for other,(bars,_,_) in data.items():
        if other==s:continue
        yes=d*(bars[i-2][3]-bars[i-26][3])>0
        if other=='BTC' and not yes:return False
        votes+=yes
    return votes>=4

def paired(data,first,last,base):
    return signals(data,first,last,base),signals(data,first,last,base,aligned)

def independent(days):
    profits=[];gross=0.
    for date,trades in days:
        for trade in trades:
            if not quantity(trade[0],trade[2],100*sizes[0]):continue
            r=replay([(date,[trade])],sizes[0],.001,False)
            gross+=replay([(date,[trade])],sizes[0],0,False)["balance"]-100
            profits.append(r['balance']-100)
    return dict(gross=gross,n=len(profits),wins=sum(p>0 for p in profits),total=sum(profits))

def compare(a,b):
    assert [x[0] for x in a]==[x[0] for x in b]
    def account(days):
        return dict(base=replay(days,sizes[0],.001,False),stress=replay(days,sizes[0],.0015,False),
                    daily=replay(days,sizes[0],.001,True),isolated=independent(days))
    return dict(first=a[0][0],last=a[-1][0],days=len(a),before=account(a),after=account(b))

if __name__=='__main__':
    if len(sys.argv)>1:
        data={}
        for s in assets:
            b,v=history(s,Path(sys.argv[1]))
            data[s]=(b['klines'],b['markPriceKlines'],v)
        a,b=paired(data,start,end,source)
        dec=fresh(end,cut,paired)
        results=[compare(a,b),compare(*dec)]
        for year in range(2023,2027):
            results.append(compare(*[[x for x in rows if x[0].startswith(str(year))] for rows in (a,b)]))
        old=json.loads(Path('docs/t8.json').read_text())
        for j,row in enumerate((a,dec[0])):
            assert json.loads(json.dumps(report(row)))==old[j]
        Path('docs/t9.json').write_text(json.dumps(results,allow_nan=False,indent=1))
    else:
        now=int(datetime.datetime.now(datetime.timezone.utc).timestamp()*1000)//D*D
        if now<=cut:sys.exit()
        a,b=fresh(cut,min(now,cut+180*D),paired)
        Path('docs/t8-forward.json').write_text(json.dumps(report(a),allow_nan=False))
        Path('docs/t9-forward.json').write_text(json.dumps(compare(a,b),allow_nan=False))
