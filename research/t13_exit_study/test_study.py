import unittest
from study import *
class Test(unittest.TestCase):
    def test_trail_causal(self):
        rows={0:(100,104,99,103,1),H:(103,104,101,102,1)}
        x=execute(rows,{},0,1,2*H,True)
        # First bar low was below new trail, but stop cannot retroactively trigger there.
        self.assertAlmostEqual(x[1],101.92)
        self.assertEqual(x[3],2*H)
    def test_stop_before_update(self):
        x=execute({0:(100,104,97,103,1)}, {},0,1,H,True)
        self.assertEqual(x[1],98.)
    def test_gap_short(self):
        rows={0:(100,101,95,96,1),H:(100,101,99,100,1)}
        self.assertEqual(execute(rows,{},0,-1,2*H,True)[1],100)
    def test_funding_boundary(self):
        x=execute({0:(100,101,99,100,1)}, {0:[[0,-.001,100]]},0,1,H,False)
        self.assertEqual(x[2],0)
    def test_signal_no_future(self):
        t=104*H;rows={i*H:(100,101,99,100,1) for i in range(120)}
        a=signal_window(rows,t)
        rows[t]=(100,999,1,800,100000)
        rows[t-4*H]=(100,999,1,800,100000)
        self.assertEqual(a,signal_window(rows,t));self.assertEqual(len(a),25)
if __name__=='__main__':unittest.main()
