"""Password-protected, read-only hosted preview. Run behind HTTPS via Gunicorn."""
import base64
import binascii
import hmac
import json
import os
import re
from pathlib import Path
from urllib.parse import parse_qs

from providers import ProviderError, configured
from server import App
import open_prices
import grocery_catalog
import grocery_photos

ROOT = Path(__file__).resolve().parent
DEMO = os.getenv("PRICERADAR_DEMO", "1") == "1"
# No shared tracking database or background polling in the hosted preview.
app = App(configured(ROOT, demo=DEMO), None, 300)
ASSETS = {
    "/": ("hosted.html", "text/html; charset=utf-8"),
    "/hosted.html": ("hosted.html", "text/html; charset=utf-8"),
    "/planner.html": ("planner.html", "text/html; charset=utf-8"),
    "/planner.js": ("planner.js", "text/javascript; charset=utf-8"),
    "/planner-core.js": ("planner-core.js", "text/javascript; charset=utf-8"),
    "/basket.html": ("basket.html", "text/html; charset=utf-8"),
    "/barcode-scan.js": ("barcode-scan.js", "text/javascript; charset=utf-8"),
    "/basket.js": ("basket.js", "text/javascript; charset=utf-8"),
    "/basket-core.js": ("basket-core.js", "text/javascript; charset=utf-8"),
    "/history.html": ("history.html", "text/html; charset=utf-8"),
    "/grocery-core.js": ("grocery-core.js", "text/javascript; charset=utf-8"),
    "/open-history.js": ("open-history.js", "text/javascript; charset=utf-8"),
    "/history.js": ("history.js", "text/javascript; charset=utf-8"),
    "/history-core.js": ("history-core.js", "text/javascript; charset=utf-8"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/app-icon.svg": ("app-icon.svg", "image/svg+xml"),
    "/account.html": ("account.html", "text/html; charset=utf-8"),
    "/account.js": ("account.js", "text/javascript; charset=utf-8"),
    "/theme.js": ("theme.js", "text/javascript; charset=utf-8"),
    "/hosted.js": ("hosted.js", "text/javascript; charset=utf-8"),
    "/live.css": ("live.css", "text/css; charset=utf-8"),
    "/hosted.css": ("hosted.css", "text/css; charset=utf-8"),
}

def account_config():
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
    if not re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co", url) or not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]{20,200}", key):
        return {"enabled": False}
    return {"enabled": True, "url": url, "key": key}

def application(environ, start_response):
    config = account_config()
    account_origin = " " + config["url"] if config["enabled"] else ""
    def respond(status, body, mime="application/json; charset=utf-8", extra=()):
        if isinstance(body, dict):
            body = json.dumps(body, allow_nan=False).encode()
        headers = [
            ("Content-Type", mime), ("Content-Length", str(len(body))),
            ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
            ("Referrer-Policy", "no-referrer"), ("Permissions-Policy", "camera=(self), microphone=(), geolocation=()"), ("X-Robots-Tag", "noindex, nofollow"),
            ("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; img-src 'self' https://pisces.bbystatic.com https://images.bestbuy.com https://i.ebayimg.com https://origin-galleryplus.ebayimg.com https://images.openfoodfacts.org; form-action 'self'; script-src 'self'; style-src 'self'; connect-src 'self'" + account_origin),
            *extra,
        ]
        start_response(status, headers)
        return [b"" if environ.get("REQUEST_METHOD") == "HEAD" else body]
    path = environ.get("PATH_INFO", "")
    method = environ.get("REQUEST_METHOD")
    if path == "/health" and method in ("GET", "HEAD"):
        return respond("200 OK", {"ok": True})
    password = os.getenv("PRICERADAR_BETA_PASSWORD", "")
    if len(password) < 24:
        return respond("503 Service Unavailable", {"error": "Set a beta password of at least 24 characters in the hosting dashboard."})
    header = environ.get("HTTP_AUTHORIZATION", "")
    actual = b""
    if header.startswith("Basic ") and len(header) < 2048:
        try:
            actual = base64.b64decode(header[6:], validate=True)
        except (ValueError, binascii.Error):
            pass
    if not hmac.compare_digest(actual, ("beta:" + password).encode()):
        return respond("401 Unauthorized", {"error": "Private beta. Sign in with username beta."},
                       extra=[("WWW-Authenticate", 'Basic realm="PriceRadar private beta", charset="UTF-8"')])
    if method not in ("GET", "HEAD"):
        return respond("405 Method Not Allowed", {"error": "Hosted preview is read-only."},
                       extra=[("Allow", "GET, HEAD")])
    if path in ASSETS:
        filename, mime = ASSETS[path]
        return respond("200 OK", (ROOT / filename).read_bytes(), mime)
    if path == "/api/account-config":
        return respond("200 OK", config)
    if path == "/api/status":
        return respond("200 OK", {"demo": DEMO, "sources": sorted(app.providers)})
    if path not in ("/api/search", "/api/stores", "/api/open-history", "/api/grocery-catalog", "/api/grocery-photo"):
        return respond("404 Not Found", {"error": "Not found."})
    if method != "GET":
        return respond("405 Method Not Allowed", {"error": "Use GET."})
    if environ.get("HTTP_SEC_FETCH_SITE") == "cross-site":
        return respond("403 Forbidden", {"error": "Cross-site lookup is disabled."})
    try:
        raw = environ.get("QUERY_STRING", "")
        if len(raw) > 2000:
            raise ValueError("Request too long.")
        params = parse_qs(raw, keep_blank_values=True, max_num_fields=6)
        def param(key):
            values = params.get(key, [""])
            if len(values) != 1:
                raise ValueError("Repeated parameter.")
            return values[0].strip()
        if path == "/api/grocery-photo":
            if set(params) != {"gtin"}:
                raise ValueError("Provide one valid GTIN.")
            return respond("200 OK", grocery_photos.lookup(param("gtin")))
        if path == "/api/grocery-catalog":
            if set(params) != {"q"}:
                raise ValueError("Provide a grocery product name.")
            return respond("200 OK", grocery_catalog.search(param("q")))
        if path == "/api/open-history":
            code, sample = param("gtin"), param("sample")
            if set(params) - {"gtin", "sample"} or (bool(code) == (sample == "1")) or sample not in ("", "1"):
                raise ValueError("Provide one valid GTIN or request recent US samples.")
            return respond("200 OK", open_prices.lookup(code or None))
        zip_code = param("zip")
        if zip_code and not re.fullmatch(r"[0-9]{5}", zip_code):
            raise ValueError("Enter a five-digit US ZIP code.")
        if path == "/api/search":
            query, pickup = param("q"), param("pickup")
            details = param("details")
            if details not in ("", "0", "1") or details == "1" and (pickup == "1" or not zip_code):
                raise ValueError("Detail lookup requires a delivery ZIP code.")
            if not 2 <= len(query) <= 100 or any(ord(c) < 32 for c in query):
                raise ValueError("Enter a product name, model or barcode (2–100 characters).")
            if pickup not in ("", "0", "1") or pickup == "1" and not zip_code:
                raise ValueError("Pickup requires a five-digit US ZIP code.")
            if not app.can_fetch("search"):
                return respond("429 Too Many Requests", {"error": "Please wait a second before searching again."})
            result = app.search(query, zip_code, pickup == "1")
            if details == "1" and "ebay" in app.providers:
                app.providers["ebay"].enrich_basket(result["offers"], query, zip_code)
            # This preview never persists retailer observations.
            for item in result["offers"]:
                item["trackable"] = False
            return respond("200 OK", result)
        sku = param("sku")
        if not re.fullmatch(r"[0-9]{1,14}", sku) or not zip_code:
            raise ValueError("A valid Best Buy SKU and US ZIP code are required.")
        if "bestbuy" not in app.providers:
            return respond("503 Service Unavailable", {"error": "Best Buy is not configured."})
        if not app.can_fetch("stores"):
            return respond("429 Too Many Requests", {"error": "Please wait a second before trying again."})
        return respond("200 OK", {"stores": app.providers["bestbuy"].stores(sku, zip_code)})
    except ValueError as exc:
        return respond("400 Bad Request", {"error": str(exc)})
    except (grocery_catalog.CatalogLimited, grocery_photos.PhotoLimited) as exc:
        return respond("429 Too Many Requests", {"error": str(exc)})
    except (grocery_catalog.CatalogUnavailable, grocery_photos.PhotoUnavailable) as exc:
        return respond("503 Service Unavailable", {"error": str(exc)})
    except ProviderError:
        return respond("502 Bad Gateway", {"error": "Retailer lookup unavailable."})
