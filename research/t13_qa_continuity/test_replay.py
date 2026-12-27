import unittest
from replay import merge_series,cooldown_violations,H,totals
class AuditTest(unittest.TestCase):
    def test_overlap_parity(self):
        self.assertEqual(merge_series({"A":{0:[1]}},{"A":{0:[1],H:[2]}}),{"A":{0:[1],H:[2]}})
        with self.assertRaises(ValueError):merge_series({"A":{0:[1]}},{"A":{0:[3]}})
    def test_cross_boundary_cooldown(self):
        self.assertEqual(cooldown_violations([0,24*H,47*H]),1)
        self.assertEqual(cooldown_violations([0,24*H,48*H]),0)
    def test_aggregate_realized_dd_not_pooled(self):
        make=lambda net,dd: {"net":net,"count":1,"gross":net,"fees":0,"slip":0,"funding":0,"dd":dd}
        r=totals([make(1,.02),make(-2,.04)])
        self.assertEqual(r["net"],-1);self.assertEqual(r["max_account_realized_dd"],.04)
if __name__=="__main__":unittest.main()
