import unittest,math
from study import regime,replay,x,D,H
class Test(unittest.TestCase):
    def test_cutoff(self):
        t=100*D+4*H
        d={i*D:100*math.exp(.01*i)for i in range(101)}
        before=regime(d,t)
        d[100*D]=10**9
        self.assertEqual(before,regime(d,t))
        self.assertEqual(before['cut'],x.iso(100*D))
    def test_orderly_cooling(self):
        t=100*D+4*H
        d={39*D:100.}
        for i in range(40,100): d[i*D]=d[(i-1)*D]*math.exp(.02 if i<70 else .01)
        f=regime(d,t)
        self.assertEqual(f['label'],'orderly_cooling')
        self.assertAlmostEqual(f['er'],1)
    def test_noisy_accelerating(self):
        t=100*D+4*H
        d={39*D:100.}
        for i in range(40,100): d[i*D]=d[(i-1)*D]*math.exp((.01 if i<70 else .03)*(-1 if i%2 else 1))
        f=regime(d,t)
        self.assertEqual(f['label'],'noisy_accelerating')
        self.assertAlmostEqual(f['er'],0)
    def test_gate(self):
        bars={'ETH':{i*H:(100,101,99,100,1e6)for i in range(30)}}
        a,ls=replay([(0,'ETH',1,{'label':'noisy_cooling'})],bars,{'ETH':{}},4*H,True,True)
        self.assertEqual(a['count'],0)
        b,ls=replay([(0,'ETH',1,{'label':'orderly_cooling'})],bars,{'ETH':{}},4*H,True,True)
        self.assertEqual(b['count'],1)
        self.assertLess(b['net'],0)
if __name__=='__main__':unittest.main()
