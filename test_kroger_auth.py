import unittest

from kroger_auth import KrogerAuthError, RequestBudget, TokenCache, token_form


class Clock:
    def __init__(self):
        self.now = 0

    def __call__(self):
        return self.now


class KrogerAuthTests(unittest.TestCase):
    def test_scope_and_grant(self):
        self.assertEqual(token_form(), {"grant_type": "client_credentials",
                                       "scope": "product.compact"})

    def test_cache_refreshes_before_expiry(self):
        clock, calls = Clock(), []

        def mint(form):
            calls.append(form)
            return {"access_token": "fixture-" + str(len(calls)),
                    "token_type": "Bearer", "expires_in": 120}

        cache = TokenCache(mint, clock)
        self.assertEqual(cache.get(), "fixture-1")
        clock.now = 59
        self.assertEqual(cache.get(), "fixture-1")
        clock.now = 60
        self.assertEqual(cache.get(), "fixture-2")
        cache.invalidate("fixture-1")
        self.assertEqual(cache.get(), "fixture-2")
        cache.invalidate("fixture-2")
        self.assertEqual(cache.get(), "fixture-3")
        self.assertEqual(len(calls), 3)

    def test_malformed_token_response_fails_closed(self):
        valid = {"access_token": "fixture", "token_type": "Bearer", "expires_in": 120}
        for response in (None, {}, {**valid, "expires_in": True},
                         {**valid, "expires_in": 0}, {**valid, "access_token": "bad\nheader"},
                         {**valid, "token_type": "wrong"}):
            with self.subTest(response=response), self.assertRaises(KrogerAuthError):
                TokenCache(lambda _: response, Clock()).get()

    def test_transport_error_is_redacted(self):
        def mint(_):
            raise RuntimeError("synthetic-secret-marker")
        with self.assertRaisesRegex(KrogerAuthError, "^Token request failed\\.$"):
            TokenCache(mint, Clock()).get()

    def test_slow_token_response_rejected(self):
        clock = Clock()
        def mint(_):
            clock.now = 90
            return {"access_token": "fixture", "token_type": "Bearer", "expires_in": 120}
        with self.assertRaises(KrogerAuthError):
            TokenCache(mint, clock).get()

    def test_separate_rolling_limits(self):
        clock = Clock()
        budget = RequestBudget({"locations": 1, "products": 2, "token": 1}, clock)
        self.assertTrue(budget.reserve("locations"))
        self.assertFalse(budget.reserve("locations"))
        self.assertTrue(budget.reserve("products"))
        clock.now = 1
        self.assertTrue(budget.reserve("products"))
        self.assertFalse(budget.reserve("products"))
        self.assertTrue(budget.reserve("token"))
        clock.now = 86400
        self.assertTrue(budget.reserve("locations"))
        self.assertTrue(budget.reserve("products"))
        self.assertFalse(budget.reserve("products"))
        clock.now = 86401
        self.assertTrue(budget.reserve("products"))

    def test_budget_rejects_bad_limits_and_endpoints(self):
        for limit in (0, True, 101):
            with self.assertRaises(ValueError):
                RequestBudget({"locations": limit, "products": 2, "token": 1})
        with self.assertRaises(ValueError):
            RequestBudget().reserve("unrecognized")


if __name__ == "__main__":
    unittest.main()
