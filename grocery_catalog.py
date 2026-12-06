"""Separate, read-only Open Food Facts product catalog (not price data)."""
import re
from threading import Lock
from time import monotonic
from urllib.parse import urlencode, urlsplit
from providers import ProviderError, request_json, safe_url, text
from open_prices import canonical

SEARCH = "https://world.openfoodfacts.org/cgi/search.pl"
FIELDS = "code,product_name,brands,quantity,image_front_small_url,countries_tags"
HEADERS = {"User-Agent":"PriceRadarUSA/0.10.1 private beta (https://github.com/elielcruz997/priceradar-usa)"}
_lock = Lock()
_last = -100.
_count = 0
_window = monotonic()
_blocked_until = -100.

class CatalogLimited(ProviderError):
    pass

class CatalogUnavailable(ProviderError):
    pass

def reserve():
    global _last, _count, _window
    with _lock:
        now = monotonic()
        if now - _window >= 86400:
            _window, _count = now, 0
        if now < _blocked_until or now - _last < 7 or _count >= 80:
            raise CatalogLimited("Catalog search is cooling down. Try later or search recent observations.")
        _last, _count = now, _count+1

def search_url(query):
    if not isinstance(query,str) or not 2 <= len(query) <= 80 or not any(c.isalnum() for c in query) or any(ord(c)<32 for c in query):
        raise ValueError("Enter a grocery product name (2–80 characters).")
    return SEARCH+"?"+urlencode({"search_terms":query,"search_simple":1,"action":"process","json":1,"page_size":20,"page":1,"fields":FIELDS,"tagtype_0":"countries","tag_contains_0":"contains","tag_0":"en:united-states"})

def normalize(data):
    if not isinstance(data,dict) or not isinstance(data.get("products"),list):
        raise ProviderError("Catalog response unavailable.")
    items, seen = [], set()
    for p in data["products"][:20]:
        if not isinstance(p,dict):
            continue
        try:
            gtin = canonical(p.get("code"))
        except (ValueError,TypeError):
            continue
        tags = p.get("countries_tags")
        name = text(p.get("product_name"),160)
        if not name or not isinstance(tags,list) or "en:united-states" not in tags or gtin in seen:
            continue
        seen.add(gtin)
        image = safe_url(p.get("image_front_small_url"),("images.openfoodfacts.org",))
        if image and not re.fullmatch(r"/images/products/[0-9/]+/front(?:_[a-z]{2,3})?\.[0-9]+\.[0-9]+\.jpg",urlsplit(image).path):
            image = None
        items.append({"gtin":gtin,"code":p["code"],"name":name,"brand":text(p.get("brands"),100),"quantity":text(p.get("quantity"),80),
                      "image_url":image,"product_url":"https://world.openfoodfacts.org/product/"+p["code"]})
    return {"source":"Open Food Facts","license":"ODbL 1.0","image_license":"CC BY-SA","items":items,"partial":True}

def search(query):
    url=search_url(query)
    reserve()
    global _blocked_until
    try:
        return normalize(request_json(url,headers=HEADERS,timeout=25))
    except ProviderError as exc:
        # Only fixed diagnostic messages from request_json/normalize, never queries,
        # response bodies, credentials or other third-party data.
        reason = str(exc)
        print("Open Food Facts catalog failure: "+reason,flush=True)
        with _lock:
            _blocked_until = monotonic()+ (3600 if "denied access" in reason else 60)
        raise CatalogUnavailable("Catalog unavailable. Try later or search recent observations.") from None
