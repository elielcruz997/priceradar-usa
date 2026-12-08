import unittest
from unittest.mock import patch
from pathlib import Path
from ebay_affiliate import campaign_id, context_header, affiliate_url
from providers import Ebay, configured

CAMPAIGN = "1234567890"  # fictional fixture only
ORIGINAL = "https://www.ebay.com/itm/sample/123456789012"
TRACKED = ORIGINAL + "?mkcid=1&campid=" + CAMPAIGN


class AffiliateTests(unittest.TestCase):
    def test_explicit_opt_in(self):
        for enabled, value in [(None, CAMPAIGN), ("0", CAMPAIGN), ("true", CAMPAIGN),
                               ("1", "123"), ("1", CAMPAIGN + "\n")]:
            self.assertIsNone(campaign_id(enabled, value))
        self.assertEqual(campaign_id("1", CAMPAIGN), CAMPAIGN)

    def test_context_preserved(self):
        ctx = "contextualLocation=country%3DUS%2Czip%3D10001"
        self.assertEqual(context_header(ctx, None), ctx)
        self.assertEqual(context_header(ctx, CAMPAIGN), ctx + ",affiliateCampaignId=" + CAMPAIGN)
        self.assertEqual(context_header(None, CAMPAIGN), "affiliateCampaignId=" + CAMPAIGN)

    def test_only_same_item_campaign_and_https(self):
        self.assertEqual(affiliate_url(ORIGINAL, TRACKED, CAMPAIGN), TRACKED)
        for url in (None, ORIGINAL, TRACKED + "&campid=0000000000",
                    TRACKED.replace("123456789012", "123456789013"),
                    TRACKED.replace("www.ebay.com", "ebay.com.example.org"),
                    TRACKED.replace("https:", "http:"),
                    TRACKED.replace("www.ebay.com", "user@www.ebay.com"),
                    TRACKED.replace(CAMPAIGN, "0000000000"),
                    TRACKED + "#fragment"):
            with self.subTest(url=url):
                self.assertIsNone(affiliate_url(ORIGINAL, url, CAMPAIGN))
        self.assertIsNone(affiliate_url(ORIGINAL, TRACKED, None))

    def test_provider_uses_api_link_only_when_enabled(self):
        item = {"itemId": "v1|123456789012|0", "title": "Synthetic item",
                "price": {"value": "9.99", "currency": "USD"},
                "itemWebUrl": ORIGINAL, "itemAffiliateWebUrl": TRACKED}
        for campaign in (None, CAMPAIGN):
            client = Ebay("fixture", "fixture", campaign)
            with patch.object(client, "access_token", return_value="fixture"), patch("providers.request_json", return_value={"itemSummaries": [item]}) as request:
                rows = client.search("sample", "10001", False)
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]["url"], TRACKED if campaign else ORIGINAL)
                self.assertEqual(rows[0].get("affiliate", False), bool(campaign))
                self.assertFalse(rows[0]["trackable"])
                header = request.call_args.kwargs["headers"]["X-EBAY-C-ENDUSERCTX"]
                self.assertIn("contextualLocation=", header)
                self.assertEqual("affiliateCampaignId=" in header, bool(campaign))

    def test_missing_affiliate_url_falls_back(self):
        item = {"itemId": "v1|123456789012|0", "title": "Synthetic item",
                "price": {"value": "9.99", "currency": "USD"}, "itemWebUrl": ORIGINAL}
        client = Ebay("fixture", "fixture", CAMPAIGN)
        with patch.object(client, "access_token", return_value="fixture"), patch("providers.request_json", return_value={"itemSummaries": [item]}):
            row = client.search("sample", "", False)[0]
            self.assertEqual(row["url"], ORIGINAL)
            self.assertNotIn("affiliate", row)

    def test_environment_and_demo_are_isolated(self):
        with patch.dict("os.environ", {"EBAY_CLIENT_ID": "fixture", "EBAY_CLIENT_SECRET": "fixture",
                                       "EBAY_AFFILIATE_CAMPAIGN_ID": CAMPAIGN}, clear=True):
            self.assertIsNone(configured(Path("."))["ebay"].campaign)
        with patch.dict("os.environ", {"EBAY_CLIENT_ID": "fixture", "EBAY_CLIENT_SECRET": "fixture",
                                       "EBAY_AFFILIATE_CAMPAIGN_ID": CAMPAIGN,
                                       "EBAY_AFFILIATE_ENABLED": "1"}, clear=True):
            self.assertEqual(configured(Path("."))["ebay"].campaign, CAMPAIGN)
            self.assertEqual(set(configured(Path("."), demo=True)), {"demo"})
