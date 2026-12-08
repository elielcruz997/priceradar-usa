import unittest

from kroger_contract import location_query, product_query, product_detail_request


class KrogerContractTests(unittest.TestCase):
    def test_store_search_preserves_leading_zero(self):
        self.assertEqual(location_query("01234"), {
            "filter.zipCode.near": "01234", "filter.radiusInMiles": 10,
            "filter.limit": 5})

    def test_store_search_rejects_bad_inputs(self):
        for args in (("1234",), ("ABCDE",), ("１２３４５",), ("12345", 101),
                     ("12345", True), ("12345", 10, 201)):
            with self.subTest(args=args), self.assertRaises(ValueError):
                location_query(*args)

    def test_product_search_requires_store(self):
        self.assertEqual(product_query("sample  milk", "00000001"), {
            "filter.term": "sample milk", "filter.locationId": "00000001",
            "filter.limit": 10})
        for location in ("", None, "1", "ABCDEFGH"):
            with self.subTest(location=location), self.assertRaises(ValueError):
                product_query("sample milk", location)

    def test_product_search_limits(self):
        for term, limit in (("ab", 10), ("a b c d e f g h i", 10),
                            ("milk\n", 10), ("milk", 51), ("milk", True)):
            with self.subTest(term=term, limit=limit), self.assertRaises(ValueError):
                product_query(term, "00000001", limit)

    def test_detail_keeps_provider_id_and_store(self):
        self.assertEqual(product_detail_request("0000000000001", "00000001"),
                         ("/v1/products/0000000000001",
                          {"filter.locationId": "00000001"}))
        for product in ("123456789012", "../locations", "12345678901234"):
            with self.subTest(product=product), self.assertRaises(ValueError):
                product_detail_request(product, "00000001")


if __name__ == "__main__":
    unittest.main()
