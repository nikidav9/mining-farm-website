import unittest
from study import *
RULE={'step':.001,'qty':.001,'minimum':5}
class Test(unittest.TestCase):
    def rows(self):return [(100.,100.1,99.9,100.,10.)]*540
    def test_delays(self):
        r=self.rows()
        r[1]=(101.,101.1,100.,101.,10.)
        r[241]=(102.,102.1,101.,102.,10.)
        # early position could hit lower stop on unchanged subsequent bars; only price/hold asserted
        a,_=execute(r,{},1,0,False,100,RULE)
        b,_=execute(r,{},1,4,False,100,RULE)
        self.assertEqual(a['entry'],101.)
        self.assertEqual(b['entry'],102.)
        self.assertEqual(a['hold_minutes'],240)
        self.assertEqual(b['reason'],'stop')
    def test_adverse_gap(self):
        r=self.rows();r[2]=(96.,97.,95.,96.,10.)
        a,_=execute(r,{},1,0,False,100,RULE)
        self.assertEqual(a['reason'],'stop')
        self.assertEqual(a['exit'],96.)
        self.assertEqual(a['hold_minutes'],2)
    def test_funding_and_stress(self):
        r=self.rows()
        # credit on entry/exit ignored; debit in between charged.
        n,_=execute(r,{1:[-1.],2:[1.],240:[-2.]},1,0,False,100,RULE)
        s,_=execute(r,{1:[-1.],2:[1.],240:[-2.]},1,0,True,100,RULE)
        self.assertAlmostEqual(n['funding'],n['qty'])
        self.assertAlmostEqual(n['net']-s['net'],n['slip'])
    def test_no_fill_volume(self):
        r=self.rows();r[1]=(100.,100.,100.,100.,0.)
        self.assertEqual(execute(r,{},1,0,False,100,RULE),(None,'no_entry_volume'))
    def test_causal_window(self):
        c=100*H;bars={t:(100,101,99,100,10)for t in range(0,c+10*H,H)}
        v=window(bars,c);bars[c]=(100,1000,1,100,1000)
        self.assertEqual(v,window(bars,c))
        self.assertEqual(len(v),25)
    def test_validation_count_timestamp(self):
        raw=[[i*M,'100','101','99','100','20',(i+1)*M-1,'10']for i in range(540)]
        hourly={j*H:(100,101,99,100,600)for j in range(9)}
        self.assertEqual(len(validate(raw,0,hourly)),540)
        raw[15][0]+=1
        with self.assertRaises(ValueError):validate(raw,0,hourly)
    def test_trade_unit_budget_and_dd(self):
        r=self.rows();r[2]=(70.,71.,69.,70.,10.)
        a=replay([(0,'X',1),(D,'X',1)],{(0,'X',1):r,(D,'X',1):r},{'X':{}},{'X':RULE},0,False)
        self.assertEqual(a['count'],1)
        self.assertGreater(a['dd'],.05)
        self.assertAlmostEqual(a['net'],a['gross']-a['fees']-a['slip']-a['funding'])
if __name__=='__main__':unittest.main()
