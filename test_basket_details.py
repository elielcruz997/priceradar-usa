import unittest
from unittest.mock import patch
from providers import Ebay, ProviderError

class DetailTests(unittest.TestCase):
    def setUp(self):
        self.provider = Ebay("test", "test")
        self.rows = [{"provider":"ebay", "id":f"v1|{i}|0", "gtin":None, "price_cents":100, "shipping_cents":None} for i in range(1,5)]

    def test_limit_and_matching_identity(self):
        def detail(url, **kwargs):
            identity = "v1|1|0" if "1%7C0" in url else "v1|999|0"
            return {"itemId":identity,"gtin":"012345600012","price":{"currency":"USD","value":"1.00"},"shippingOptions":[{"shippingCost":{"currency":"USD","value":"0.00"}}]}
        with patch.object(self.provider,"access_token",return_value="test"), patch("providers.request_json",side_effect=detail) as request:
            self.assertEqual(self.provider.enrich_basket(self.rows,"012345600012","10001"),2)
            self.assertEqual(request.call_count,2)
        self.assertEqual(self.rows[0]["gtin"],"012345600012")
        self.assertEqual(self.rows[0]["shipping_cents"],0)
        self.assertIsNone(self.rows[1]["gtin"])
        self.assertIsNone(self.rows[2]["gtin"])

    def test_budget_and_failure(self):
        with patch.object(self.provider,"access_token",return_value="test"), patch("providers.request_json",side_effect=ProviderError("unavailable")) as request:
            self.assertEqual(self.provider.enrich_basket(self.rows,"012345600012","10001"),1)
            self.provider.detail_count = 300
            self.assertEqual(self.provider.enrich_basket(self.rows,"012345600012","10001"),0)
            self.assertEqual(request.call_count,1)
        self.assertIsNone(self.rows[0]["gtin"])

    def test_names_do_not_enrich(self):
        self.assertEqual(self.provider.enrich_basket(self.rows,"MacBook Air","10001"),0)
