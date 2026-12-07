from datetime import date
import json
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit, parse_qs

import open_prices
from providers import ProviderError
from test_hosted import HostedTests

class OpenPriceTests(unittest.TestCase):
    def row(self, **kw):
        base={"id":1,"type":"PRODUCT","product_code":"012345600012","product_name":"Test fixture",
              "location_id":55,"location_osm_address_country_code":"us",
              "location_osm_brand":"Sample Store","location_osm_address_city":"New York",
              "location_osm_address_postcode":"10001","price":"2.49","price_per":"UNIT",
              "currency":"USD","date":"2026-12-01","price_is_discounted":False,
              "duplicate_of":None,"owner":"must-not-export","proof_file_path":"private-proof"}
        return {"row":{**base,**kw}}

    def test_normalization_and_rejections(self):
        rows=[self.row(),self.row(id=2,currency="CAD"),self.row(id=3,location_osm_address_country_code="ca"),
              self.row(id=4,price_per="KILOGRAM"),self.row(id=5,date="2026-12-07"),
              self.row(id=6,product_code="012345600013"),self.row(id=7,product_code="4006381333931"),
              self.row(id=8,duplicate_of=1),self.row(id=9,price="1.999"),self.row(id=10,location_id=None),
              self.row(id=11,price_is_discounted=None),self.row(id=12,price="NaN"),self.row(id=13,product_code="00000000"),
              self.row(id=14,location_osm_address_country_code="useless"),self.row(id=15,product_code="0012345600012",price="1.99",price_is_discounted=True,price_per=None),self.row(id=16,type="CATEGORY",price_per=None),self.row()]
        result=open_prices.normalize({"rows":rows,"partial":False,"num_rows_total":len(rows)},"012345600012",date(2026,12,6))
        self.assertEqual(len(result["rows"]),2)
        self.assertEqual({r["cents"] for r in result["rows"]},{249,199})
        self.assertTrue(all(r["gtin"]=="00012345600012" for r in result["rows"]))
        self.assertNotIn("owner",json.dumps(result))
        self.assertNotIn("proof_file_path",json.dumps(result))
        self.assertFalse(result["partial"])
        self.assertEqual(result["license"],"ODbL 1.0")
        self.assertEqual(open_prices.normalize({"rows":[],"partial":True},"012345600012")["rows"],[])
        with self.assertRaises(ProviderError):open_prices.normalize({"wrong":[]})

    def test_query_is_bounded_and_validated(self):
        query=parse_qs(urlsplit(open_prices.lookup_url("012345600012")).query)
        self.assertEqual(query["length"],["100"])
        self.assertIn('"product_code" = \'012345600012\'',query["where"][0])
        self.assertIn('"currency" = \'USD\'',query["where"][0])
        self.assertIn('"type" = \'PRODUCT\'',query["where"][0])
        self.assertNotIn('"price_per"',query["where"][0])
        for bad in ("00000000","012345600013","';DROP TABLE",""):
            with self.assertRaises(ValueError):open_prices.canonical(bad)
        self.assertNotIn("product_code",parse_qs(urlsplit(open_prices.lookup_url(None)).query)["where"][0])

    def test_endpoint_permissions_and_validation(self):
        client=HostedTests()
        with patch("hosted.open_prices.lookup",return_value={"license":"ODbL 1.0","rows":[]}) as lookup:
            self.assertEqual(client.call("/api/open-history","sample=1",auth=False)[0][0],"401 Unauthorized")
            self.assertEqual(client.call("/api/open-history","sample=1",cross_site=True)[0][0],"403 Forbidden")
            self.assertEqual(client.call("/api/open-history","sample=1",method="POST")[0][0],"405 Method Not Allowed")
            self.assertEqual(client.call("/api/open-history","sample=1&gtin=012345600012")[0][0],"400 Bad Request")
            lookup.assert_not_called()
            status,body=client.call("/api/open-history","gtin=012345600012")
            self.assertEqual(status[0],"200 OK")
            self.assertEqual(status[1]["Cache-Control"],"no-store")
            lookup.assert_called_once_with("012345600012")
        with patch("hosted.open_prices.lookup",side_effect=ProviderError("unavailable")):
            self.assertEqual(client.call("/api/open-history","sample=1")[0][0],"502 Bad Gateway")

    def test_exact_api_normalization(self):
        row=self.row()["row"]
        row["location"]={"id":55,"type":"OSM","osm_address_country_code":"us","osm_brand":"Example"}
        row["product"]={"product_name":"Test fixture"}
        result=open_prices.normalize_api({"items":[row,{**row,"id":2,"location":{**row["location"],"osm_address_country_code":"ca"}}],"total":2},"012345600012")
        self.assertEqual(len(result["rows"]),1)
        self.assertEqual(result["rows"][0]["cents"],249)
        self.assertNotIn("owner",json.dumps(result))
        query=parse_qs(urlsplit(open_prices.exact_url("012345600012")).query)
        self.assertIn("012345600012",query["product_code__in"][0].split(","))
        self.assertEqual(query["currency"],["USD"])
        self.assertEqual(query["size"],["50"])

    def test_recent_rest_lookup_filters_us_and_uses_no_barcode(self):
        row=self.row()["row"]
        row["location"]={"id":55,"type":"OSM","osm_address_country_code":"us"}
        ca={**row,"id":2,"location":{**row["location"],"osm_address_country_code":"ca"}}
        with patch("open_prices.reserve"),patch("open_prices.request_json",return_value={"items":[row,ca],"total":200}) as fetch:
            result=open_prices.lookup()
            self.assertEqual(len(result["rows"]),1)
            self.assertTrue(result["partial"])
            url=fetch.call_args.args[0]
            self.assertEqual(urlsplit(url).hostname,"prices.openfoodfacts.org")
            q=parse_qs(urlsplit(url).query)
            self.assertEqual(q["currency"],["USD"])
            self.assertEqual(q["size"],["50"])
            self.assertNotIn("product_code__in",q)
