"""Optional, transient exact-GTIN packaging photo lookup. No catalog or image persistence."""
import re
from threading import Lock
from time import monotonic
from urllib.parse import urlencode,urlsplit
from providers import ProviderError,ProviderHTTPError,request_json,safe_url
from open_prices import canonical

BASE="https://world.openfoodfacts.org/api/v3/product/"
HEADERS={"User-Agent":"PriceRadarUSA/0.11 (https://github.com/elielcruz997/priceradar-usa)"}
LICENSE="https://creativecommons.org/licenses/by-sa/3.0/"
_lock=Lock()
_window=monotonic()
_last=-100.
_count=0
_blocked=-100.

class PhotoUnavailable(ProviderError):pass
class PhotoLimited(ProviderError):pass

def photo_url(code):
    canonical(code)
    return BASE+code+"?"+urlencode({"fields":"code,selected_images,image_front_small_url","product_type":"food","lc":"en","cc":"us"})

def normalize(data,code):
    wanted=canonical(code)
    empty={"gtin":wanted,"image_url":None,"source":"Open Food Facts","license_url":LICENSE}
    if not isinstance(data,dict):return empty
    p=data.get("product")
    if not isinstance(p,dict):return empty
    try:
        if canonical(p.get("code"))!=wanted:return empty
    except (ValueError,TypeError):return empty
    selected=p.get("selected_images")
    front=selected.get("front") if isinstance(selected,dict) else None
    small=front.get("small") if isinstance(front,dict) else None
    candidates=[small.get("en")] if isinstance(small,dict) else []
    if isinstance(small,dict):candidates.extend(small.values())
    candidates.append(p.get("image_front_small_url"))
    for candidate in candidates:
        url=safe_url(candidate,("images.openfoodfacts.org",))
        if not url:continue
        parsed=urlsplit(url)
        m=re.fullmatch(r"/images/products/([0-9/]+)/front(?:_[a-z]{2,3})?\.[0-9]+\.(?:100|200|400)\.jpg",parsed.path)
        if not m or parsed.query or parsed.fragment:continue
        try:
            if canonical(m.group(1).replace("/",""))!=wanted:continue
        except (ValueError,TypeError):continue
        return {**empty,"image_url":url,"source_url":"https://world.openfoodfacts.org/product/"+p["code"],"credit":"Open Food Facts contributors (CC BY-SA)"}
    return empty

def reserve():
    global _window,_last,_count
    with _lock:
        now=monotonic()
        if now-_window>=86400:_window,_count=now,0
        if now<_blocked or now-_last<5 or _count>=40:raise PhotoLimited("Photo requests are limited. Try later.")
        _last,_count=now,_count+1

def lookup(code):
    global _blocked
    url=photo_url(code)
    reserve()
    try:
        return normalize(request_json(url,headers=HEADERS,timeout=12),code)
    except ProviderHTTPError as exc:
        print("Open Food Facts photo API HTTP status:",exc.status,flush=True)
        if exc.status == 404:
            return normalize({},code)
        with _lock:_blocked=monotonic()+(3600 if exc.status in (401,403,429) else 60)
        raise PhotoUnavailable("Photo service unavailable. Search and history remain available.") from None
    except ProviderError as exc:
        # Never retry automatically or use alternate hosts to circumvent access limits.
        with _lock:_blocked=monotonic()+(3600 if "denied access" in str(exc) or "rate limit" in str(exc) else 60)
        raise PhotoUnavailable("Photo service unavailable. Search and history remain available.") from None
