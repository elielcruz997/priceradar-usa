import unittest
from datetime import date
from retailer_readiness import readiness

class RetailerReadinessTests(unittest.TestCase):
    def test_deny_by_default(self):
        for rec in (None,{},{"retailer":"kroger","official_api":True}):
            self.assertEqual(readiness(rec),{"live":False,"history":False,"alerts":False})
    def test_separate_permissions(self):
        day=date(2026,12,7)
        rec={"retailer":"kroger","market":"US","official_api":True,"no_cost":True,"display_allowed":True,"comparison_allowed":True,"permission_reference":"TEST FIXTURE only","valid_until":day,"daily_limit":100}
        self.assertEqual(readiness(rec,day),{"live":True,"history":False,"alerts":False})
        self.assertEqual(readiness({**rec,"retention_allowed":True,"alerts_allowed":True},day),{"live":True,"history":True,"alerts":True})
        self.assertFalse(readiness({**rec,"comparison_allowed":False},day)["live"])
        self.assertFalse(readiness({**rec,"no_cost":False},day)["live"])
        self.assertFalse(readiness({**rec,"valid_until":date(2026,12,6)},day)["live"])
        self.assertFalse(readiness({**rec,"daily_limit":True},day)["live"])
