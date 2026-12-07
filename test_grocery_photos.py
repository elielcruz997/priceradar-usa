import unittest
from unittest.mock import patch
from grocery_photos import normalize,photo_url,lookup,PhotoLimited,PhotoUnavailable
from providers import ProviderError
from test_hosted import HostedTests

class GroceryPhotoTests(unittest.TestCase):
    def test_exact_barcode_and_image(self):
        code="0813305015736"
        url="https://images.openfoodfacts.org/images/products/081/330/501/5736/front_en.1.200.jpg"
        data={"product":{"code":code,"selected_images":{"front":{"small":{"en":url}}}}}
        self.assertEqual(normalize(data,code)["image_url"],url)
        self.assertEqual(normalize(data,"00813305015736")["image_url"],url)
        self.assertIsNone(normalize(data,"3017620422003")["image_url"])
        for bad in ("https://example.com/image.jpg",url.replace("081/330/501/5736","301/762/042/2003"),url+"?x=1",url.replace("front_en","nutrition_en"),url.replace("https:","http:")):
            self.assertIsNone(normalize({"product":{"code":code,"image_front_small_url":bad}},code)["image_url"])
        self.assertIsNone(normalize({"product":{"code":code}},code)["image_url"])
        with self.assertRaises(ValueError):photo_url("00000000")
    def test_endpoint_and_limits(self):
        c=HostedTests()
        with patch("hosted.grocery_photos.lookup",return_value={"image_url":None}) as fn:
            self.assertEqual(c.call("/api/grocery-photo","gtin=0813305015736",auth=False)[0][0],"401 Unauthorized")
            self.assertEqual(c.call("/api/grocery-photo","gtin=0813305015736",cross_site=True)[0][0],"403 Forbidden")
            self.assertEqual(c.call("/api/grocery-photo","gtin=0813305015736&x=1")[0][0],"400 Bad Request")
            fn.assert_not_called()
            self.assertEqual(c.call("/api/grocery-photo","gtin=0813305015736")[0][0],"200 OK")
            fn.assert_called_once_with("0813305015736")
        with patch("hosted.grocery_photos.lookup",side_effect=PhotoLimited("Limited")):
            self.assertEqual(c.call("/api/grocery-photo","gtin=0813305015736")[0][0],"429 Too Many Requests")
        with patch("grocery_photos.reserve"),patch("grocery_photos.request_json",side_effect=ProviderError("Retailer rate limit reached.")),patch("grocery_photos._blocked",-100.):
            with self.assertRaises(PhotoUnavailable):lookup("0813305015736")

    def test_missing_product_is_not_an_outage(self):
        from providers import ProviderHTTPError
        with patch("grocery_photos.reserve"),patch("grocery_photos.request_json",side_effect=ProviderHTTPError("Not found",404)):
            self.assertIsNone(lookup("0813305015736")["image_url"])
