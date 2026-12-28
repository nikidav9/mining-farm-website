import copy,unittest
from study import *
def fixture():
    d={}
    for sym in SYMS:
        r=[];prev=100.
        for t in range(WARM,END,H):
            price=prev*1.0001 if sym=='BTCUSDT' else 100.+(.3 if (t-WARM)//H%2 else 0)
            r.append([t,prev,max(prev,price),min(prev,price),price,100,t+H-1])
            prev=price
        d[sym]=r
    i=(START-WARM)//H+1
    d['ETHUSDT'][i-1][1:6]=[100,100,95,95,250]
    d['ETHUSDT'][i][1:6]=[95,97,95,97,100]
    return d,i
class TestReplay(unittest.TestCase):
    def test_signal_exec_next_bar(self):
        d,i=fixture();x=simulate(d,.0015);first=x['ledger'][0]
        self.assertEqual(first['asset'],'ETHUSDT');self.assertEqual(first['t'],WARM+i*H)
        self.assertAlmostEqual(first['gross'],100*(97/95-1))
        self.assertAlmostEqual(first['cost'],100*(1+97/95)*.0015)
    def test_future_mutation_does_not_change_signal(self):
        d,i=fixture();r=validate(d);rr=lambda r:{s:[0.]+[math.log(b[3]/a[3]) for a,b in zip(v,v[1:])] for s,v in r.items()}
        self.assertEqual(pick(r,rr(r),i),'ETHUSDT')
        d['ETHUSDT'][i][1:6]=[95,150,90,140,9999]
        b=validate(d);self.assertEqual(pick(b,rr(b),i),'ETHUSDT')
    def test_bad_bar(self):
        d,i=fixture();d['ETHUSDT'].pop(i)
        with self.assertRaises(AssertionError):validate(d)
    def test_equal_day_count(self):
        d,i=fixture();r=simulate(d,.0015);s=simulate(d,.003)
        self.assertEqual(len(r['days']),365)
        self.assertEqual(r['trades'],s['trades'])
        self.assertLess(s['final'],r['final'])
        self.assertAlmostEqual(r['pnl'],r['gross']-r['fees'])
if __name__=='__main__':unittest.main()
