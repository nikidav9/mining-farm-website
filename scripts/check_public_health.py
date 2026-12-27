import json
import tempfile
import unittest
from pathlib import Path
from public_health import report, COINS, TREND_COINS, FOUR_H

NOW = 1800000000
SUCCESS = dict(market="success", trend="success", radar="success")

class TestPublicHealth(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.market = {"q": {c: {"price": 100, "change": 0, "ts": NOW-10} for c in COINS},
                       "scan": [{"s":c, "time":NOW-899, "states":[0,1,-1], "vol":1} for c in COINS]}
        self.trend = {"seen": (NOW-30)*1000, "end": ((NOW-30)//FOUR_H)*FOUR_H*1000,
                      "start": (NOW-86400)*1000,
                      "markets":[[c,100,110,-.1,110,-.1] for c in TREND_COINS],
                      "result": {}, "t2": {}, "t3": {}}
        self.radar = [[f"COIN{i}",100,99,100,10000,0,(NOW-10)*1000] for i in range(20)]
        self.write()

    def write(self):
        for filename, data in (("market.json",self.market), ("trend-forward.json",self.trend),("radar.json",self.radar)):
            (self.root/filename).write_text(json.dumps(data))

    def result(self, outcomes=SUCCESS, now=NOW):
        return report(self.root, now, outcomes, "1234", "1")

    def status(self, name, outcomes=SUCCESS):
        return next(r["status"] for r in self.result(outcomes)["components"] if r["name"] == name)

    def test_all_current(self):
        a = self.result()
        self.assertEqual(a["status"],"current")
        self.assertEqual(a["scope"],"public_replay_only")
        self.assertEqual(a["run_id"],"1234")
        self.assertEqual(set(a),{"schema","generated_at","run_id","run_attempt","scope","components","status"})

    def test_failed_refresh_preserves_distinction(self):
        self.assertEqual(self.status("market",{**SUCCESS,"market":"failure"}),"unconfirmed")
        self.assertEqual(self.result({**SUCCESS,"market":"failure"})["status"],"degraded")

    def test_old_fallback(self):
        for r in self.market["q"].values():
            r["ts"]-=3600
        for r in self.market["scan"]:
            r["time"]-=3600
        self.write()
        self.assertEqual(self.status("market"),"stale")
        self.assertEqual(self.status("market",{**SUCCESS,"market":"failure"}),"stale")

    def test_partial_invalid_data(self):
        self.market["q"].pop("BTC")
        self.write()
        self.assertEqual(self.status("market"),"invalid")
        self.assertEqual(self.status("radar"),"current")

    def test_missing_and_corrupt(self):
        (self.root/"radar.json").unlink()
        (self.root/"market.json").write_text("{")
        self.assertEqual(self.status("radar"),"invalid")
        self.assertEqual(self.status("market"),"invalid")

    def test_trend_replay_boundary(self):
        self.trend["end"]-=FOUR_H*1000
        self.write()
        self.assertEqual(self.status("trend"),"invalid")

    def test_future_timestamps(self):
        self.radar[0][6]=(NOW+61)*1000
        self.write()
        self.assertEqual(self.status("radar"),"invalid")

    def test_no_update_even_if_data_looks_fresh(self):
        self.assertEqual(self.status("trend",{}),"unconfirmed")
    
    def test_missing_replay_results(self):
        self.trend["t2"]=None
        self.write()
        self.assertEqual(self.status("trend"),"invalid")

if __name__=="__main__":
    unittest.main()
