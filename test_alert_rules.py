import unittest
from datetime import datetime, timedelta, timezone
from alert_rules import eligible_target_match

class AlertRulesTests(unittest.TestCase):
    def test_denies_unlicensed_stale_and_wrong_product(self):
        now=datetime(2026,12,6,tzinfo=timezone.utc)
        target={"gtin":"00012345600012","condition":"new","fulfillment":"online","location_key":"US","target_cents":10000}
        observation={**target,"source_id":"licensed","currency":"USD","item_cents":9000,"observed_at":now}
        source={"source_id":"licensed","license_reference":"written authorization test fixture","archive_allowed":True,"display_allowed":True,"alerts_allowed":True,"valid_until":now+timedelta(days=1)}
        self.assertTrue(eligible_target_match(target,observation,source,now))
        for key in ("archive_allowed","display_allowed","alerts_allowed"):
            self.assertFalse(eligible_target_match(target,observation,{**source,key:False},now))
        for extra in ({"item_cents":10001},{"condition":"used"},{"gtin":"00012345600013"},{"currency":"EUR"},{"source_id":"unlicensed"},{"observed_at":now-timedelta(days=2)},{"observed_at":now+timedelta(seconds=1)}):
            self.assertFalse(eligible_target_match(target,{**observation,**extra},source,now))
        self.assertFalse(eligible_target_match(target,observation,{**source,"valid_until":now},now))
