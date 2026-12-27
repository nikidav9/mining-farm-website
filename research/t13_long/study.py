"""Run train, then locked final once. Keep cache outside the repository."""
from engine import *
import hashlib,csv
def fingerprint():
    return {p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [*root.glob('*.py'),root/'PROTOCOL.md',root/'lots.json',root/'universe.json',root/'pool.txt']}
def dump(name,obj):
    (root/name).write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,indent=1))
def savecsv(name,rows):
    with (root/name).open('w') as f:
        out=csv.DictWriter(f,fieldnames=rows[0].keys());out.writeheader();out.writerows(rows)
def grid(book,a,b,model,phase,baseonly=False):
    result=[]
    for k,h,v in itertools.product(modes,intervals,variants):
        if baseonly and (v!='base' or h!=1):continue
        for stop,stress in itertools.product((0,.05,.1),(False,True)):
            row=simulate(book[k,h],a,b,h,v,model.get(f'{k}-{h}'),stop,stress)
            result.append(dict(phase=phase,start=date(a),end=date(b-1),mode=k,hours=h,variant=v,stop=round(stop*100),stress=int(stress),**row))
    return result
def fit(book,until):
    model={f'{k}-{h}':projection([r for r in rows if r[0]<until]) for (k,h),rows in book.items()}
    train=grid(book,start,until,model,'train')
    selection={}
    for k in modes:
        eligible=[]
        for r in train:
            if r['mode']!=k or r['stress'] or r['stop'] or r['count']<30 or r['sharpe'] is None:continue
            stress=next(x for x in train if x['mode']==k and x['hours']==r['hours'] and x['variant']==r['variant'] and not x['stop'] and x['stress'])
            if stress['net']>0:eligible.append((r['sharpe'],r['hours'],r['variant']))
        selection[str(k)]=max(eligible)[1:] if eligible else None
    return dict(model=model,selection=selection),train

def train(cache):
    book,info=events(cache,start,split)
    windows={};out=[];training=[]
    for a,b,phase in [(ts('2025-03-01'),ts('2025-06-01'),'wf1'),(ts('2025-06-01'),split,'wf2'),(split,finish,'final')]:
        fitrow,table=fit(book,a)
        windows[phase]=fitrow
        training.extend(table)
        if phase!='final':out+=grid(book,a,b,fitrow['model'],phase)
    dump('frozen.json',dict(hashes=fingerprint(),windows=windows))
    savecsv('training.csv',training);savecsv('walk.csv',out)
    print({k:r['selection'] for k,r in windows.items()})
def final(cache):
    lock=json.loads((root/'frozen.json').read_text())
    assert fingerprint()==lock['hashes']
    models=lock['windows']['final']['model']
    with (root/'opened.lock').open('x') as f:
        f.write(hashlib.sha256((root/'frozen.json').read_bytes()).hexdigest())
    book,info=events(cache,start,finish)
    out=grid(book,split,finish,models,'final')+grid(book,start,finish,{},'full',True)
    savecsv('final.csv',out)
    dump('coverage.json',info)
    dump('capital.json',{label:benchmark(cache,a,b) for label,a,b in [
        ('full',start,finish),('wf1',ts('2025-03-01'),ts('2025-06-01')),('wf2',ts('2025-06-01'),split),('final',split,finish)]})
    with (root/'trades.csv').open('w') as f:
        writer=csv.writer(f)
        writer.writerow('mode day hour symbol direction qty entry exit reason gross commission slip funding equity'.split())
        for k in modes:
            log=[]
            simulate(book[k,1],start,finish,1,'base',None,log=log)
            writer.writerows([[k,*r] for r in log])
if __name__=='__main__':
    {'train':train,'final':final}[sys.argv[1]](Path(sys.argv[2]))
