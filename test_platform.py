import http.client
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, unquote, urlsplit

from providers import BestBuy, Ebay, LocalCatalog, ProviderError, cents, is_gtin, safe_url
from server import App, Handler, ThreadingHTTPServer
from tracking import Tracker


class ProviderTests(unittest.TestCase):
    def test_best_buy_upc_and_unknown_delivery(self):
        fixture = {"products": [
            {"sku": 123, "name": "Sample product", "salePrice": 123.45,
             "upc": "012345678905", "url": "https://www.bestbuy.com/a",
             "onlineAvailability": True},
            {"sku": 456, "name": "Missing price", "url": "https://www.bestbuy.com/b"},
        ]}
        with patch("providers.request_json", return_value=fixture) as fetch:
            offers = BestBuy("fake-test-key").search("0012345678905", "", False)
        self.assertIn("upc=012345678905", fetch.call_args.args[0])
        self.assertEqual(len(offers), 1)
        self.assertEqual(offers[0]["price_cents"], 12345)
        self.assertIsNone(offers[0]["shipping_cents"])
        self.assertFalse(offers[0]["trackable"])

    def test_best_buy_zip_store_returns_no_store_price(self):
        fixture = {"stores": [{"name": "Sample store", "postalCode": "02108",
                               "lowStock": True, "distance": 1.2}]}
        with patch("providers.request_json", return_value=fixture) as fetch:
            stores = BestBuy("fake-test-key").stores("123", "02108")
        url = urlsplit(fetch.call_args.args[0])
        self.assertEqual(url.path, "/v1/products/123/stores.json")
        self.assertEqual(parse_qs(url.query)["postalCode"], ["02108"])
        self.assertTrue(stores[0]["low_stock"])
        self.assertNotIn("price", stores[0])

    def test_ebay_oauth_reused_and_pickup_is_distinct(self):
        listing = {"itemId": "v1|1|0", "title": "Sample listing",
                   "price": {"currency": "USD", "value": "200.00"},
                   "itemWebUrl": "https://www.ebay.com/itm/1",
                   "shippingOptions": [{"shippingCost": {"currency": "USD", "value": "9.50"}}]}
        with patch("providers.request_json", side_effect=[
            {"access_token": "fixture-token", "expires_in": 7200},
            {"itemSummaries": [listing]}, {"itemSummaries": [listing]},
        ]) as fetch:
            client = Ebay("fake-id", "fake-secret")
            shipping = client.search("012345678905", "02108", False)
            pickup = client.search("camera", "02108", True)
        first = fetch.call_args_list[1]
        args = parse_qs(urlsplit(first.args[0]).query)
        self.assertEqual(args["gtin"], ["012345678905"])
        self.assertNotIn("q", args)
        self.assertIn("deliveryPostalCode:02108", args["filter"][0])
        self.assertEqual(unquote(first.kwargs["headers"]["X-EBAY-C-ENDUSERCTX"]),
                         "contextualLocation=country=US,zip=02108")
        self.assertIn("pickupPostalCode:02108", unquote(fetch.call_args.args[0]))
        self.assertEqual(shipping[0]["shipping_cents"], 950)
        self.assertFalse(shipping[0]["trackable"])
        self.assertIsNone(pickup[0]["shipping_cents"])

    def test_invalid_money_and_links(self):
        for price in ("NaN", "Infinity", "-1", "2.999", None, True):
            with self.subTest(price=price):
                self.assertIsNone(cents(price))
        self.assertIsNone(safe_url("https://www.bestbuy.com.evil.invalid/a", ("www.bestbuy.com",)))
        self.assertIsNone(safe_url("https://reader@www.bestbuy.com/a", ("www.bestbuy.com",)))
        self.assertTrue(is_gtin("012345678905"))
        self.assertFalse(is_gtin("012345678900"))


class PlatformTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        db = Path(self.temp.name) / "history.sqlite3"
        self.path = Path(self.temp.name) / "catalog.json"
        self.set_price(27900)
        self.tracker = Tracker(db)
        self.failing = BestBuy("fake-test-key")
        self.app = App({"authorized": LocalCatalog("authorized", self.path),
                        "bestbuy": self.failing}, self.tracker, 300)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.app = self.app
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        self.worker = Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.02})
        self.worker.start()
        self.addCleanup(self.shutdown)

    def shutdown(self):
        self.server.shutdown()
        self.worker.join()
        self.server.server_close()
        self.app.pool.shutdown()

    def set_price(self, price):
        self.path.write_text(json.dumps([{"id": "sony", "title": "Sony headphones",
                                        "price_cents": price, "gtin": "012345678905"}]),
                             encoding="utf-8")

    def get(self, method, path, body=None, headers=None):
        client = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        try:
            client.request(method, path, body, headers or {})
            response = client.getresponse()
            raw = response.read()
            return response.status, json.loads(raw) if response.headers.get_content_type() == "application/json" else raw
        finally:
            client.close()

    def test_provider_failure_does_not_hide_other_results(self):
        with patch.object(self.failing, "search", side_effect=ProviderError("Provider unavailable.")):
            status, data = self.get("GET", "/api/search?q=0012345678905&zip=02108")
        self.assertEqual(status, 200)
        self.assertEqual([(o["provider"], o["id"]) for o in data["offers"]], [("authorized", "sony")])
        self.assertIn("error", [s["status"] for s in data["sources"]])
        self.assertEqual(self.get("GET", "/api/search?q=sony&zip=abcde")[0], 400)
        self.assertEqual(self.get("GET", "/api/search?q=sony&pickup=1")[0], 400)

    def test_background_poll_persists_change_and_alert(self):
        headers = {"Content-Type": "application/json", "Origin": self.origin}
        body = json.dumps({"provider": "authorized", "offer_id": "sony", "target_cents": 25000})
        with patch("providers.now", return_value="2026-01-01T10:00:00+00:00"):
            status, track = self.get("POST", "/api/tracks", body, headers)
        self.assertEqual(status, 201)
        self.assertIsNone(track["alert_at"])
        self.set_price(24900)
        with patch("providers.now", return_value="2026-01-01T10:05:00+00:00"):
            self.tracker.poll(self.app.refresh)
        _, data = self.get("GET", "/api/tracks")
        self.assertEqual(data["tracks"][0]["latest_cents"], 24900)
        self.assertEqual(len(data["tracks"][0]["history"]), 2)
        self.assertTrue(data["tracks"][0]["alert_at"])
        self.assertEqual(self.get("DELETE", f"/api/tracks?id={track['id']}",
                                  headers={"Origin": self.origin}), (200, {"removed": True}))

    def test_host_origin_and_licensed_restrictions(self):
        self.assertEqual(self.get("GET", "/", headers={"Host": "other.invalid"})[0], 403)
        self.assertEqual(self.get("GET", "/tracking.py")[0], 404)
        self.assertEqual(self.get("GET", "/api/tracks", headers={"Sec-Fetch-Site": "cross-site"})[0],
                         403)
        body = json.dumps({"provider": "bestbuy", "offer_id": "123", "target_cents": 25000})
        self.assertEqual(self.get("POST", "/api/tracks", body, {"Content-Type": "application/json"})[0],
                         403)
        headers = {"Content-Type": "application/json", "Origin": self.origin}
        self.assertEqual(self.get("POST", "/api/tracks", body, headers)[0], 400)
        self.assertEqual(self.get("GET", "/api/tracks"), (200, {"tracks": []}))

    def test_static_entrypoints_serve(self):
        status, page = self.get("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b"Retailer-facing project demonstration", page)
        self.assertIn(b"Fictional data", page)
        self.assertIn(b"connect-src 'none'", page)
        self.assertIn(b"form-action 'none'", page)
        self.assertIn(b"Private beta (password required)", page)
        self.assertNotIn(b"fetch(", page)
        self.assertNotIn(b"localStorage", page)
        self.assertIn(b"PriceRadar", self.get("GET", "/live.html")[1])
        self.assertEqual(self.get("GET", "/live.js")[0], 200)

if __name__ == "__main__":
    unittest.main()
