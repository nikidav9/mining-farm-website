import copy, unittest
from carry_replay import *
def fixture(rate=.0002):
    bars=[[t,'100','100','100','100'] for t in range(WARM,END+D,D)]
    funding=[{'fundingTime':t,'fundingRate':str(rate),'markPrice':'100'} for t in range(WARM,END,8*3600000)]
    return {'spot':copy.deepcopy(bars),'perp':copy.deepcopy(bars),'funding':funding}
class CarryTests(unittest.TestCase):
    def test_funding_and_fees_boundary(self):
        d=fixture();r=sleeve(d,'gated',.0015)
        n=3*((END-START)//D)-1
        self.assertAlmostEqual(r['funding'],80*.0002*n)
        self.assertAlmostEqual(r['fees'],.48)
        self.assertAlmostEqual(r['final'],200+r['funding']-.48)
        self.assertEqual(r['entries'],1);self.assertEqual(r['exits'],1)
        self.assertEqual(r['breaches'],[])
    def test_cash_on_negative(self):
        r=sleeve(fixture(-.0001),'gated',.0015)
        self.assertEqual(r['entries'],0);self.assertEqual(r['final'],200)
    def test_future_mutation(self):
        d=fixture();r=sleeve(d,'gated',.0015);cut=ms('2025-01-01')
        for x in d['funding']:
            if x['fundingTime']>=cut:x['fundingRate']='-.0003'
        n=(cut-START)//D;v=sleeve(d,'gated',.0015)
        self.assertEqual(r['days'][:n],v['days'][:n])
        self.assertNotEqual(r['final'],v['final'])
    def test_missing_bar_and_funding(self):
        d=fixture();d['spot'].pop(100)
        with self.assertRaises(AssertionError):validate(d)
        d=fixture();d['funding'].pop(100)
        with self.assertRaises(AssertionError):validate(d)
    def test_margin_warning(self):
        d=fixture();d['perp'][100][2]='400'
        self.assertTrue(sleeve(d,'always',.0015)['breaches'])
    def test_stress_cost(self):
        d=fixture();self.assertLess(sleeve(d,'gated',.003)['final'],sleeve(d,'gated',.0015)['final'])
if __name__=='__main__':unittest.main()
