import os
import unittest
from unittest.mock import patch
from hosted import account_config, application
from test_hosted import HostedTests

class AccountConfigTests(unittest.TestCase):
    def test_missing_config(self):
        with patch.dict(os.environ, {"SUPABASE_URL":"","SUPABASE_PUBLISHABLE_KEY":""}):
            self.assertEqual(account_config(), {"enabled":False})
    def test_publishable_key_only(self):
        with patch.dict(os.environ, {"SUPABASE_URL":"https://abcdefghijklmnopqrst.supabase.co","SUPABASE_PUBLISHABLE_KEY":"sb_publishable_"+"a"*30}):
            self.assertTrue(account_config()["enabled"])
        with patch.dict(os.environ, {"SUPABASE_URL":"https://abcdefghijklmnopqrst.supabase.co","SUPABASE_PUBLISHABLE_KEY":"sb_secret_"+"a"*30}):
            self.assertEqual(account_config(), {"enabled":False})
    def test_reject_injected_origin(self):
        with patch.dict(os.environ, {"SUPABASE_URL":"https://abcdefghijklmnopqrst.supabase.co; script-src *","SUPABASE_PUBLISHABLE_KEY":"sb_publishable_"+"a"*30}):
            self.assertFalse(account_config()["enabled"])
    def test_config_behind_beta_gate(self):
        status,_=HostedTests().call("/api/account-config", auth=False)
        self.assertTrue(status[0].startswith("401"))

if __name__ == "__main__":
    unittest.main()
