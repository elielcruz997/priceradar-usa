import unittest

from kroger_response import normalize_locations, normalize_products


def fixture(**item_fields):
    return {"data": [{"productId": "0000000000001", "description": "Fictional milk",
                      "items": [{"itemId": "0000000000002", **item_fields}]}]}


class KrogerResponseTests(unittest.TestCase):
    def test_locations_preserve_identifiers_and_skip_invalid_rows(self):
        row = {"locationId": "00000001", "name": "Fictional store",
               "address": {"zipCode": "01234"}}
        result = normalize_locations({"data": [None, row, row, {"locationId": 1}]})
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["location_id"], "00000001")
        self.assertEqual(result[0]["zip"], "01234")

    def test_regular_promo_and_size_are_separate(self):
        row = normalize_products(fixture(price={"regular": 4.99, "promo": 3.49},
                                          size="1 gal", soldBy="unit"), "00000001")[0]
        self.assertEqual((row["regular_cents"], row["promo_cents"]), (499, 349))
        self.assertEqual(row["size"], "1 gal")
        self.assertEqual(row["sold_by"], "unit")
        self.assertIsNone(row["shipping_cents"])
        self.assertFalse(row["trackable"])

    def test_no_national_price_fallback(self):
        row = normalize_products(fixture(nationalPrice={"regular": 4.99}), "00000001")[0]
        self.assertIsNone(row["regular_cents"])
        self.assertIsNone(row["promo_cents"])

    def test_invalid_prices_remain_unknown(self):
        for value in (0, -1, True, "2.99", float("nan"), float("inf"), 1.001):
            with self.subTest(value=value):
                row = normalize_products(fixture(price={"regular": value}), "00000001")[0]
                self.assertIsNone(row["regular_cents"])

    def test_instore_does_not_imply_stock(self):
        row = normalize_products(fixture(fulfillment={"instore": True}), "00000001")[0]
        self.assertIs(row["fulfillment"]["instore"], True)
        self.assertIsNone(row["stock_level"])
        self.assertIsNone(row["fulfillment"]["curbside"])
        row = normalize_products(fixture(inventory={"stockLevel": "TEMPORARILY_OUT_OF_STOCK"},
                                         fulfillment={"instore": True}), "00000001")[0]
        self.assertEqual(row["stock_level"], "TEMPORARILY_OUT_OF_STOCK")

    def test_weight_estimate_not_package_total(self):
        row = normalize_products(fixture(soldBy="weight", price={"regularPerUnitEstimate": 5.25}),
                                 "00000001")[0]
        self.assertEqual(row["sold_by"], "weight")
        self.assertEqual(row["regular_unit_estimate_cents"], 525)
        self.assertIsNone(row["regular_cents"])

    def test_details_shape_and_bad_payload(self):
        self.assertEqual(len(normalize_products({"data": fixture()["data"][0]}, "00000001")), 1)
        self.assertEqual(normalize_products({"data": [None, {}]}, "00000001"), [])
        with self.assertRaises(ValueError):
            normalize_products(fixture(), "")


if __name__ == "__main__":
    unittest.main()
