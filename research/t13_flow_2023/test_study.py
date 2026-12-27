import unittest
from study import *
class Test(unittest.TestCase):
    def setUp(self):self.prev=[(100,101,99,100,1e6,.5e6)]*24
    def test_long(self):self.assertEqual(flow(self.prev+[(100,106,99,105,2e6,.7e6)])[1],1)
    def test_short(self):self.assertEqual(flow(self.prev+[(100,101,94,95,2e6,1.3e6)])[1],-1)
    def test_no_signal(self):
        self.assertIsNone(flow(self.prev+[(100,106,99,105,2e6,1.1e6)]))
        self.assertIsNone(flow(self.prev+[(100,106,99,105,1e6,.3e6)]))
    def test_delayed_window(self):
        data={i*H:[100,101,99,100,1e6,.5e6] for i in range(110)}
        w=window(data,104*H)
        for i in range(100,110):data[i*H]=[100,110,98,110,1e6,0]
        self.assertEqual(w,window(data,104*H))
    def test_volume_parse(self):
        from download import parse_bar
        row=[0,'100','101','99','100','1',H-1,'100',1,'0.4','40','0']
        self.assertEqual(parse_bar(row,0)[-1],40)
        row[10]='101'
        with self.assertRaises(ValueError):parse_bar(row,0)
if __name__=='__main__':unittest.main()
