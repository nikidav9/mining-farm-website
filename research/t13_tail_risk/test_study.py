import unittest
from study import *
class Test(unittest.TestCase):
    def test_floor(self):
        self.assertAlmostEqual(tail_fraction([100]*25,1),.005/.023)
    def test_monotone_downside(self):
        a=[100*(.98**i) for i in range(25)]
        b=[100*(.95**i) for i in range(25)]
        self.assertLess(tail_fraction(b,1),tail_fraction(a,1))
        self.assertGreater(tail_fraction(b,-1),tail_fraction(b,1))
        self.assertLessEqual(tail_fraction(b,-1),.22)
    def test_cutoff(self):
        bars={i*H:[100,100,100,100,1] for i in range(130)};t=104*H
        prior=fraction(bars,t,1)
        for i in range(100,130):bars[i*H][3]=1.
        self.assertEqual(prior,fraction(bars,t,1))
    def test_qty(self):
        self.assertEqual(qty(100,100,{'step':.01,'qty':.01,'minimum':20},.19),0)
        self.assertAlmostEqual(qty(100,100,{'step':.01,'qty':.01,'minimum':20},.22),.22)
    def test_bad(self):
        with self.assertRaises(ValueError):tail_fraction([100]*24+[0],1)
if __name__=='__main__':unittest.main()
