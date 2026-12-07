import unittest
from unittest.mock import patch
from urllib.parse import urlsplit, parse_qs
from providers import Ebay, ebay_search_gtin

class CurrentOfferTests(unittest.TestCase):
    def test_padded_gtin(self):
        self.assertEqual(ebay_search_gtin("00016000275287"),"016000275287")
        self.assertEqual(ebay_search_gtin("00813305015736"),"813305015736")
        self.assertEqual(ebay_search_gtin("04006381333931"),"4006381333931")
        self.assertEqual(ebay_search_gtin("4006381333931"),"4006381333931")
        self.assertEqual(ebay_search_gtin("00000000"),"00000000")
        self.assertEqual(ebay_search_gtin("00016000275288"),"00016000275288")
    def test_ebay_query(self):
        provider=Ebay("test","test")
        with patch.object(provider,"access_token",return_value="test"),patch("providers.request_json",return_value={"itemSummaries":[]}) as request:
            provider.search("00016000275287","",False)
            p=parse_qs(urlsplit(request.call_args.args[0]).query)
            self.assertEqual(p["gtin"],["016000275287"])
            self.assertNotIn("q",p)
            provider.search("Honey Nut Cheerios","",False)
            p=parse_qs(urlsplit(request.call_args.args[0]).query)
            self.assertEqual(p["q"],["Honey Nut Cheerios"])
            self.assertNotIn("gtin",p)
