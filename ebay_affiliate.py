"""Opt-in EPN integration helpers. No network, persistence or user tracking."""
import re
from urllib.parse import parse_qs, urlsplit

DOMAINS = ("www.ebay.com", "ebay.com")


def campaign_id(enabled, campaign):
    if enabled == "1" and isinstance(campaign, str) and re.fullmatch(r"[0-9]{10}", campaign):
        return campaign
    return None


def context_header(existing, campaign):
    if not campaign_id("1", campaign):
        return existing
    return ",".join(part for part in (existing, "affiliateCampaignId=" + campaign) if part)


def item_url(url):
    if (not isinstance(url, str) or len(url) > 2000 or "\\" in url
            or any(ord(c) < 33 or ord(c) > 126 for c in url)):
        return None
    try:
        parts = urlsplit(url)
        if (parts.scheme != "https" or parts.hostname not in DOMAINS
                or parts.username is not None or parts.password is not None
                or parts.port not in (None, 443) or parts.fragment):
            return None
        match = re.fullmatch(r"/itm/(?:[^/]+/)?([0-9]{1,20})/?", parts.path)
        if match:
            return parts, match[1]
    except ValueError:
        pass
    return None


def affiliate_url(original, candidate, campaign):
    """Use only the official API response URL for the same item and campaign."""
    if not campaign_id("1", campaign):
        return None
    a, b = item_url(original), item_url(candidate)
    if a is None or b is None or a[1] != b[1]:
        return None
    try:
        query = parse_qs(b[0].query, keep_blank_values=True, max_num_fields=40)
        if query.get("campid") == [campaign]:
            return candidate
    except ValueError:
        pass
    return None
