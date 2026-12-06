import unittest
from unittest.mock import patch
from urllib.parse import parse_qs,urlsplit
from grocery_catalog import normalize,search_url
from test_hosted import HostedTests

class CatalogTests(unittest.TestCase):
    def test_metadata_and_image_allowlist(self):
        item={"code":"0813305015736","product_name":"Fixture bread","countries_tags":["en:united-states"],"image_front_small_url":"https://images.openfoodfacts.org/images/products/081/330/501/5736/front_en.1.200.jpg"}
        rows=normalize({"products":[item,{**item,"code":"4006381333931","countries_tags":["en:germany"]},{**item,"code":"3017620422003","image_front_small_url":"https://example.com/image.jpg"},item]})["items"]
        self.assertEqual(len(rows),2)
        self.assertTrue(rows[0]["image_url"])
        self.assertIsNone(rows[1]["image_url"])
        self.assertEqual(rows[0]["gtin"],"00813305015736")
    def test_query_and_permissions(self):
        q=parse_qs(urlsplit(search_url("bread & butter")).query)
        self.assertEqual(q["search_terms"],["bread & butter"])
        self.assertEqual(q["page_size"],["20"])
        for bad in ("","x","a\nb"," "*20):
            with self.assertRaises(ValueError):search_url(bad)
        c=HostedTests()
        with patch("hosted.grocery_catalog.search",return_value={"items":[]}) as lookup:
            self.assertEqual(c.call("/api/grocery-catalog","q=bread",auth=False)[0][0],"401 Unauthorized")
            self.assertEqual(c.call("/api/grocery-catalog","q=bread",cross_site=True)[0][0],"403 Forbidden")
            self.assertEqual(c.call("/api/grocery-catalog","q=bread&zip=98118")[0][0],"400 Bad Request")
            self.assertEqual(c.call("/api/grocery-catalog","q=bread",method="POST")[0][0],"405 Method Not Allowed")
            lookup.assert_not_called()
            self.assertEqual(c.call("/api/grocery-catalog","q=bread")[0][0],"200 OK")
            lookup.assert_called_once_with("bread")
