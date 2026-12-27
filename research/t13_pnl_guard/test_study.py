import unittest
from dataclasses import replace
from study import *
def row(t=1,gross=.1):
    return Trade(t,"X",1.,10.,gross,.001,.001,0.,100.)
class Test(unittest.TestCase):
    def test_warmup_and_causality(self):
        rows=[row(t) for t in range(42)]
        decisions0=list(decisions(rows))
        self.assertFalse(any(x[1] for x in decisions0[:40]))
        self.assertTrue(decisions0[40][1])
        rows[40]=replace(rows[40],gross=-100)
        changed=list(decisions(rows))
        self.assertEqual([x[1] for x in decisions0[:41]],[x[1] for x in changed[:41]])
        self.assertFalse(changed[41][1])
    def test_stress_and_funding(self):
        r=replace(row(),funding=.003)
        self.assertAlmostEqual(r.net_per_unit(True),.094)
        self.assertLess(r.net_per_unit(True),r.net_per_unit(False))
    def test_rounding_and_account_stop(self):
        self.assertEqual(size(100,row(),{"X":[.1,.1,5,.01]}),2.2)
        out=replay([row(t,-3.) for t in range(10)],{"X":[.1,.1,5,.01]},0,99,False,False)
        self.assertTrue(out["halted"]);self.assertEqual(out["count"],1)
    def test_full_replay(self):
        x=run();self.assertEqual(x["input_count"],7784)
        self.assertEqual(x,run())
if __name__=="__main__":unittest.main()
