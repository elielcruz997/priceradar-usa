import unittest
from unittest.mock import patch
from providers import BestBuy, Ebay

class RetailerImageTests(unittest.TestCase):
    def test_bestbuy_allowed_photo(self):
        item = {"sku": 123, "name":"Test", "salePrice":20,
                "url":"https://www.bestbuy.com/site/test/123.p",
                "image":"https://pisces.bbystatic.com/image2/test.jpg"}
        with patch("providers.request_json", return_value={"products":[item]}) as request:
            found = BestBuy("fake").search("test", "", False)
        self.assertIn("image", request.call_args.args[0])
        self.assertEqual(found[0]["image_url"], item["image"])
        item["image"] = "https://example.com/tracker.png"
        with patch("providers.request_json", return_value={"products":[item]}):
            self.assertIsNone(BestBuy("fake").search("test", "", False)[0]["image_url"])
    def test_ebay_image(self):
        item = {"itemId":"example", "title":"Test", "price":{"value":"20","currency":"USD"},
                "itemWebUrl":"https://www.ebay.com/itm/123",
                "image":{"imageUrl":"https://i.ebayimg.com/test.jpg"}}
        with patch.object(Ebay, "access_token", return_value="fake"), patch("providers.request_json", return_value={"itemSummaries":[item]}):
            result = Ebay("fake","fake").search("test", "", False)
        self.assertEqual(result[0]["image_url"], item["image"]["imageUrl"])
        self.assertFalse(result[0]["trackable"])
        self.assertIsNone(result[0]["gtin"])
    def test_ebay_missing_image(self):
        item = {"itemId":"example", "title":"Test", "price":{"value":"20","currency":"USD"},
                "itemWebUrl":"https://www.ebay.com/itm/123"}
        with patch.object(Ebay, "access_token", return_value="fake"), patch("providers.request_json", return_value={"itemSummaries":[item]}):
            self.assertIsNone(Ebay("fake","fake").search("test", "", False)[0]["image_url"])

if __name__ == "__main__":
    unittest.main()
