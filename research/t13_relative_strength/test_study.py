import unittest
from study import *
class Gate(unittest.TestCase):
    def rows(self,r):
        return {i*H:[1,1,1,(1+r if i>=35 else 1),1] for i in range(70)}
    def test_relative_long_short(self):
        a,b=self.rows(.06),self.rows(.02)
        self.assertTrue(pass_gate((40*H,'X',1),{'X':a},b))
        self.assertFalse(pass_gate((40*H,'X',-1),{'X':a},b))
        self.assertTrue(pass_gate((40*H,'X',-1),{'X':b},a))
    def test_market_move_no_edge(self):
        a=self.rows(.05);self.assertFalse(pass_gate((40*H,'X',1),{'X':a},a))
    def test_no_future(self):
        a,b=self.rows(.06),self.rows(.02);before=relative(a,b,40*H)
        for i in range(36,70):a[i*H][3]=100.;b[i*H][3]=.001
        self.assertEqual(before,relative(a,b,40*H))
    def test_missing_reference(self):
        with self.assertRaises(KeyError):relative(self.rows(.05),{},40*H)
if __name__=='__main__':unittest.main()
