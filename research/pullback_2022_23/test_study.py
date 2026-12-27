import unittest
from study import *
class Test(unittest.TestCase):
 def test_oscillator(self):
  self.assertEqual(oscillator([3,2,1]),0);self.assertEqual(oscillator([1,2,3]),100);self.assertEqual(oscillator([1,1,1]),50)
  self.assertAlmostEqual(oscillator([3,2,2.5]),100/3)
 def test_causal(self):
  r=[Bar(i*H,100,101,99,100+i/100,1000)for i in range(220)]
  old=features(r)
  r[205]=Bar(205*H,100,100,1,1,1)
  self.assertEqual(old[:205],features(r)[:205])
 def test_stop_and_gap(self):
  rows=[Bar(i*H,100,100,100,100,1000)for i in range(5)]
  rows[2]=Bar(2*H,95,96,94,95,1000)
  out=replay(rows,H,4*H,SLIP,feat=[(True,0),(False,0),(False,0),(False,0),(False,0)])
  trade=out["trades"][0];self.assertEqual(trade["raw_exit"],95)
  self.assertEqual(trade["reason"],"gap_stop")
  self.assertLess(trade["net"],0)
 def test_signal_earlier_and_queued_exit(self):
  rows=[Bar(i*H,100+i,101+i,100+i,100+i,1000)for i in range(5)]
  out=replay(rows,H,4*H,SLIP,feat=[(True,1),(False,51),(True,1),(False,50),(False,50)])
  t=out["trades"][0];self.assertEqual(t["t"],H);self.assertEqual(t["exit_bar"],2*H);self.assertEqual(t["reason"],"oscillator")
 def test_cost_stress(self):
  b=Bar(0,100,101,99,100,1)
  a,p=opening(200,b,SLIP);e,t=closing(a,p,100,H,SLIP,"end")
  self.assertAlmostEqual(e-200,t["net"])
  a,p=opening(200,b,STRESS_SLIP);e2,t=closing(a,p,100,H,STRESS_SLIP,"end")
  self.assertLess(e2,e)
if __name__=="__main__":unittest.main()
