"""Small adapters for official US retail APIs and explicitly authorized local data."""

import base64
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
import json
from math import isfinite
import os
from pathlib import Path
import re
from threading import Lock
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from ebay_affiliate import campaign_id, context_header, affiliate_url


class ProviderError(Exception):
    def __init__(self, message, *, http_status=None):
        super().__init__(message)
        self.http_status = http_status


class ProviderHTTPError(ProviderError):
    def __init__(self, message, status):
        super().__init__(message)
        self.status = status


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def request_json(url, *, headers=None, form=None, timeout=7):
    req = Request(url, headers={"Accept": "application/json", **(headers or {})},
                  data=urlencode(form).encode() if form else None)
    try:
        with build_opener(NoRedirect()).open(req, timeout=timeout) as reply:
            body = reply.read(2_000_001)
        if len(body) > 2_000_000:
            raise ProviderError("Retailer response exceeded the size limit.")
        data = json.loads(body)
    except HTTPError as exc:
        if exc.code in (401, 403):
            raise ProviderHTTPError("Retailer denied access. Check the key and API permissions.", exc.code) from None
        if exc.code == 429:
            raise ProviderHTTPError("Retailer rate limit reached. Try again later.", exc.code) from None
        raise ProviderHTTPError("Retailer could not complete this request.", exc.code) from None
    except (OSError, ValueError, RecursionError):
        raise ProviderError("Retailer did not return usable data. Try again later.") from None
    if not isinstance(data, dict):
        raise ProviderError("Retailer returned an unexpected response.")
    return data


def cents(value):
    if isinstance(value, bool):
        return None
    try:
        amount = Decimal(str(value)) * 100
        if not amount.is_finite() or not 0 <= amount <= 100_000_000:
            return None
        if amount != amount.to_integral_value():
            return None
        return int(amount)
    except (InvalidOperation, ValueError, OverflowError):
        return None


def usd(obj):
    return cents(obj.get("value")) if isinstance(obj, dict) and obj.get("currency") == "USD" else None


def is_gtin(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{8}|[0-9]{12,14}", value):
        return False
    return sum(int(digit) * (1 if i % 2 == 0 else 3)
               for i, digit in enumerate(reversed(value))) % 10 == 0


def ebay_search_gtin(value):
    """Use equivalent conventional UPC-A/EAN-13 for zero-padded GTINs."""
    if not is_gtin(value) or not value.strip("0"):
        return value
    if len(value) in (13,14) and value[:-12] == "0" * (len(value)-12):
        return value[-12:]
    if len(value) == 14 and value.startswith("0"):
        return value[1:]
    return value


def text(value, limit=200):
    return value.strip()[:limit] if isinstance(value, str) else ""


def safe_url(url, domains=()):
    if not isinstance(url, str) or len(url) > 1000 or "\\" in url or any(ord(c) < 33 for c in url):
        return None
    try:
        u = urlsplit(url)
        if (u.scheme == "https" and u.hostname and not u.username and not u.password
                and u.port in (None, 443) and (not domains or u.hostname in domains)):
            return url
    except ValueError:
        pass
    return None


def seller_feedback(item):
    seller = item.get("seller")
    if not isinstance(seller, dict):
        return None
    percentage = seller.get("feedbackPercentage")
    score = seller.get("feedbackScore")
    # Keep only numeric feedback; no seller identifiers or usernames.
    value = None
    if isinstance(percentage, str) and re.fullmatch(r"[0-9]{1,3}(?:\.[0-9]{1,4})?", percentage):
        if 0 <= float(percentage) <= 100:
            value = float(percentage)
    score = score if type(score) is int and -100000000 <= score <= 100000000 else None
    return {"percentage": value, "score": score} if value is not None or score is not None else None


def offer(provider, id, title, price, shipping, url, *, condition="", gtin=None, sku=None,
          trackable=False, available=None, image_url=None, feedback=None):
    return {
        "provider": provider, "id": id, "title": title, "price_cents": price,
        "shipping_cents": shipping, "url": url, "condition": condition,
        "gtin": gtin if is_gtin(gtin) else None, "sku": sku,
        "observed_at": now(), "trackable": trackable, "available": available,
        "image_url": image_url, "seller_feedback": feedback,
    }


class BestBuy:
    name = "bestbuy"

    def __init__(self, key):
        self.key = key

    def search(self, query, zip_code, pickup):
        if pickup:
            return []  # Product keyword search is not inventory search; stores are queried by SKU.
        if is_gtin(query) and len(query.lstrip("0")) <= 12 and len(query) >= 12:
            criterion = "upc=" + query.lstrip("0").zfill(12)
        elif is_gtin(query):
            return []
        else:
            words = re.findall(r"[A-Za-z0-9-]+", query)[:8]
            if not words:
                return []
            criterion = "&".join("search=" + quote(word, safe="") for word in words)
        url = "https://api.bestbuy.com/v1/products(" + criterion + ")?" + urlencode({
            "apiKey": self.key, "format": "json", "pageSize": 12,
            "show": "sku,name,salePrice,url,upc,onlineAvailability,image",
        })
        result = []
        items = request_json(url).get("products", [])
        for item in items if isinstance(items, list) else []:
            if not isinstance(item, dict):
                continue
            sku = str(item.get("sku", ""))
            title = text(item.get("name"))
            cost = cents(item.get("salePrice"))
            link = safe_url(item.get("url"), ("www.bestbuy.com", "bestbuy.com"))
            if not re.fullmatch(r"[0-9]{1,14}", sku) or not title or not link or not cost:
                continue
            result.append(offer(self.name, sku, title, cost, None, link, gtin=item.get("upc"),
                                sku=sku, available=item.get("onlineAvailability") is True,
                                image_url=safe_url(item.get("image"), ("pisces.bbystatic.com", "images.bestbuy.com"))))
        return result

    def stores(self, sku, zip_code):
        url = f"https://api.bestbuy.com/v1/products/{sku}/stores.json?" + urlencode({
            "apiKey": self.key, "postalCode": zip_code,
        })
        stores = request_json(url).get("stores", [])
        if not isinstance(stores, list):
            raise ProviderError("The retailer did not return a store list.")
        return [{
            "name": text(s.get("name")), "city": text(s.get("city")),
            "state": text(s.get("state"), 2), "postal_code": text(s.get("postalCode"), 10),
            "distance": s.get("distance") if type(s.get("distance")) in (int, float) and 0 <= s["distance"] <= 10000 and isfinite(s["distance"]) else None,
            "low_stock": s.get("lowStock") is True,
        } for s in stores[:40] if isinstance(s, dict)]


class Ebay:
    name = "ebay"

    def __init__(self, client_id, secret, campaign=None):
        self.campaign = campaign_id("1", campaign)
        self.credentials = base64.b64encode(f"{client_id}:{secret}".encode()).decode()
        self.token = ""
        self.expires = 0
        self.lock = Lock()
        self.detail_lock = Lock()
        self.detail_window = monotonic()
        self.detail_count = 0

    def enrich_basket(self, offers, query, zip_code):
        # Only enrich missing GTINs for existing barcode-search results. No
        # persistence, no background fetches, no client-supplied listing IDs.
        if not is_gtin(query) or not zip_code:
            return 0
        attempts = 0
        for row in offers:
            if attempts >= 2:
                break
            if row.get("provider") != "ebay" or row.get("gtin"):
                continue
            identity = row.get("id")
            if not isinstance(identity, str) or not re.fullmatch(r"v1\|[0-9]{1,20}\|[0-9]{1,20}", identity):
                continue
            with self.detail_lock:
                if monotonic() - self.detail_window >= 86400:
                    self.detail_window = monotonic()
                    self.detail_count = 0
                if self.detail_count >= 300:
                    break
                self.detail_count += 1
            attempts += 1
            try:
                headers = {"Authorization": "Bearer " + self.access_token(),
                           "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
                           "X-EBAY-C-ENDUSERCTX": "contextualLocation=" + quote(f"country=US,zip={zip_code}", safe="")}
                detail = request_json("https://api.ebay.com/buy/browse/v1/item/" + quote(identity, safe=""), headers=headers)
                if detail.get("itemId") != identity:
                    continue
                code = detail.get("gtin")
                if is_gtin(code) and code.strip("0"):
                    row["gtin"] = code
                # Do not combine newer shipping data with a different price.
                if usd(detail.get("price")) == row.get("price_cents") and row.get("shipping_cents") is None:
                    shipping = detail.get("shippingOptions", [])
                    costs = [usd(opt.get("shippingCost")) for opt in shipping if isinstance(opt, dict)] if isinstance(shipping, list) else []
                    known = [cost for cost in costs if cost is not None]
                    if known:
                        row["shipping_cents"] = min(known)
            except ProviderError:
                # The original candidate remains available for manual review.
                break
        return attempts

    def access_token(self):
        with self.lock:
            if monotonic() >= self.expires:
                body = request_json("https://api.ebay.com/identity/v1/oauth2/token",
                    headers={"Authorization": "Basic " + self.credentials,
                             "Content-Type": "application/x-www-form-urlencoded"},
                    form={"grant_type": "client_credentials",
                          "scope": "https://api.ebay.com/oauth/api_scope"})
                token = body.get("access_token")
                if not isinstance(token, str) or not re.fullmatch(r"[!-~]{1,4096}", token):
                    raise ProviderError("eBay did not issue an application token.")
                self.token = token
                ttl = body.get("expires_in")
                self.expires = monotonic() + (max(0, min(ttl, 7200) - 60) if type(ttl) is int else 0)
            return self.token

    def search(self, query, zip_code, pickup):
        params = {"gtin" if is_gtin(query) else "q": ebay_search_gtin(query) if is_gtin(query) else query, "limit": 40}
        filters = ["buyingOptions:{FIXED_PRICE}", "itemLocationCountry:US"]
        headers = {"Authorization": "Bearer " + self.access_token(),
                   "X-EBAY-C-MARKETPLACE-ID": "EBAY_US"}
        if zip_code:
            headers["X-EBAY-C-ENDUSERCTX"] = "contextualLocation=" + quote(
                f"country=US,zip={zip_code}", safe="")
        ctx = context_header(headers.get("X-EBAY-C-ENDUSERCTX"), self.campaign)
        if ctx:
            headers["X-EBAY-C-ENDUSERCTX"] = ctx
        if pickup:
            filters += ["deliveryOptions:{SELLER_ARRANGED_LOCAL_PICKUP}", "pickupCountry:US",
                        f"pickupPostalCode:{zip_code}", "pickupRadius:25",
                        "pickupRadiusUnit:mi"]
        else:
            filters.append("deliveryCountry:US")
            if zip_code:
                filters.append(f"deliveryPostalCode:{zip_code}")
        params["filter"] = ",".join(filters)
        items = request_json("https://api.ebay.com/buy/browse/v1/item_summary/search?"
                             + urlencode(params), headers=headers).get("itemSummaries", [])
        result = []
        for item in items if isinstance(items, list) else []:
            if not isinstance(item, dict):
                continue
            id, title = text(item.get("itemId"), 120), text(item.get("title"))
            cost, link = usd(item.get("price")), safe_url(item.get("itemWebUrl"),
                                                        ("www.ebay.com", "ebay.com"))
            if not (id and title and cost and link):
                continue
            shipping_options = item.get("shippingOptions", [])
            ship = [usd(s.get("shippingCost")) for s in shipping_options
                    if isinstance(s, dict)] if isinstance(shipping_options, list) else []
            known = [s for s in ship if s is not None]
            tracked = affiliate_url(link, item.get("itemAffiliateWebUrl"), self.campaign)
            result.append(offer(self.name, id, title, cost,
                                min(known) if known and not pickup else None, tracked or link,
                                condition=text(item.get("condition"), 50),
                                gtin=item.get("gtin"),
                                feedback=seller_feedback(item),
                                image_url=safe_url(item["image"].get("imageUrl"), ("i.ebayimg.com", "origin-galleryplus.ebayimg.com")) if isinstance(item.get("image"), dict) else None))
            if tracked:
                result[-1]["affiliate"] = True
        return result


class LocalCatalog:
    """An operator-owned or explicitly tracking-licensed file; never populated by retail APIs."""

    def __init__(self, name, path):
        self.name = name
        self.path = Path(path)

    def offers(self):
        try:
            with self.path.open("rb") as file:
                body = file.read(1_000_001)
            data = json.loads(body) if len(body) <= 1_000_000 else None
        except (OSError, ValueError, RecursionError) as exc:
            raise ProviderError("The local catalog could not be read.") from exc
        if not isinstance(data, list):
            raise ProviderError("The local catalog must be a JSON offer list.")
        result = {}
        for row in data[:1000]:
            if not isinstance(row, dict):
                continue
            id, title = text(row.get("id"), 80), text(row.get("title"))
            price = row.get("price_cents")
            ship = row.get("shipping_cents")
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", id) or not title or (
                type(price) is not int or not 0 < price <= 10_000_000
            ):
                continue
            result[id] = offer(self.name, id, title, price,
                ship if type(ship) is int and 0 <= ship <= 100_000_000 else None,
                safe_url(row.get("url")) if self.name == "authorized" else None,
                condition=text(row.get("condition"), 50), gtin=row.get("gtin"), trackable=True)
        return result

    def search(self, query, zip_code, pickup):
        if pickup:
            return []
        return [o for o in self.offers().values() if (
            o["gtin"] and o["gtin"].lstrip("0") == query.lstrip("0")
            if is_gtin(query)
            else all(word in o["title"].lower() for word in query.lower().split())
        )][:20]

    def get(self, id):
        return self.offers().get(id)


def configured(root, *, demo=False):
    if demo:
        return {"demo": LocalCatalog("demo", root / "demo-offers.json")}
    providers = {}
    if key := os.environ.get("BESTBUY_API_KEY"):
        providers["bestbuy"] = BestBuy(key)
    if os.environ.get("EBAY_CLIENT_ID") and os.environ.get("EBAY_CLIENT_SECRET"):
        providers["ebay"] = Ebay(os.environ["EBAY_CLIENT_ID"], os.environ["EBAY_CLIENT_SECRET"],
                                 campaign=campaign_id(os.environ.get("EBAY_AFFILIATE_ENABLED"),
                                                      os.environ.get("EBAY_AFFILIATE_CAMPAIGN_ID")))
    if path := os.environ.get("PRICERADAR_AUTHORIZED_FEED"):
        providers["authorized"] = LocalCatalog("authorized", path)
    return providers
