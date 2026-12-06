"""Read-only, separate ODbL Open Prices data from the public dataset viewer.

Never merge these observations with closed retailer data or treat them as offers.
"""
from datetime import date, datetime, timezone, timedelta
from threading import Lock
from time import monotonic
from urllib.parse import urlencode
from providers import ProviderError, cents, is_gtin, request_json, text

DATASET = "openfoodfacts/open-prices"
SOURCE = "https://huggingface.co/datasets/openfoodfacts/open-prices"
LICENSE = "https://opendatacommons.org/licenses/odbl/1-0/"
ENDPOINT = "https://datasets-server.huggingface.co/filter"
# Small private-beta budget: one request every 3 seconds, at most 120 per
# rolling 24-hour process window. No persistence or background requests.
_lock = Lock()
_window = monotonic()
_last = -100.0
_count = 0

def canonical(code):
    if not is_gtin(code) or not code.strip("0"):
        raise ValueError("Enter a valid UPC or GTIN including its check digit.")
    return code.zfill(14)

def lookup_url(code):
    country = '("location_osm_address_country_code" = \'us\' OR "location_osm_address_country_code" = \'US\')'
    where = country + ' AND "currency" = \'USD\' AND "type" = \'PRODUCT\''
    if code:
        gtin = canonical(code)
        forms = [gtin[-n:] for n in (8,12,13,14) if gtin[:-n].strip("0") == ""]
        where += " AND (" + " OR ".join('"product_code" = \'' + value + "'" for value in forms) + ")"
    return ENDPOINT + "?" + urlencode({"dataset":DATASET,"config":"default","split":"prices",
        "where":where,"orderby":'"date" DESC',"length":100,"offset":0})

def reserve():
    global _window, _last, _count
    with _lock:
        now = monotonic()
        if now - _window >= 86400:
            _window, _count = now, 0
        if now - _last < 3 or _count >= 120:
            raise ProviderError("Open Prices lookup limit reached. Try again later.")
        _last, _count = now, _count + 1

def normalize(data, code=None, today=None):
    today = today or datetime.now(timezone.utc).date()
    wanted = canonical(code) if code else None
    if not isinstance(data, dict) or not isinstance(data.get("rows"), list):
        raise ProviderError("Open Prices returned an unexpected dataset response.")
    rows, seen = [], set()
    for entry in data["rows"][:100]:
        row = entry.get("row") if isinstance(entry, dict) else None
        if not isinstance(row, dict):
            continue
        try:
            barcode = canonical(row.get("product_code"))
            day = date.fromisoformat(row.get("date"))
        except (ValueError, TypeError):
            continue
        country = text(row.get("location_osm_address_country_code"), 20).lower()
        price = cents(row.get("price"))
        location = row.get("location_id")
        identity = row.get("id")
        discounted = row.get("price_is_discounted")
        if (wanted and barcode != wanted or country != "us" or row.get("currency") != "USD"
            or row.get("type") != "PRODUCT" or "price_per" not in row or row.get("price_per") not in (None, "", "UNIT") or row.get("duplicate_of") is not None
            or price is None or day > today or type(location) is not int or location <= 0
            or type(identity) is not int or identity <= 0 or identity in seen
            or type(discounted) is not bool):
            continue
        seen.add(identity)
        rows.append({"id":identity,"gtin":barcode,"product_code":row["product_code"],
            "product":text(row.get("product_name"),160) or text(row.get("product_product_name"),160) or "Product "+barcode,
            "store_id":location,"store":text(row.get("location_osm_brand"),100) or text(row.get("location_osm_name"),100) or "Store",
            "city":text(row.get("location_osm_address_city"),100),
            "zip":text(row.get("location_osm_address_postcode"),12),
            "day":day.isoformat(),"cents":price,"discounted":discounted})
    rows.sort(key=lambda r:(r["day"],r["id"]),reverse=True)
    total = data.get("num_rows_total")
    return {"source":"Open Prices by Open Food Facts","source_url":SOURCE,"license":"ODbL 1.0",
            "license_url":LICENSE,"currency":"USD","country":"US","price_per":"UNIT",
            "retrieved_on":today.isoformat(),"rows":rows,
            "partial":data.get("partial") is not False or len(data["rows"])>=100 or type(total) is not int or total>len(data["rows"]),
            "upstream_count":total if type(total) is int and total>=0 else None}

def lookup(code=None):
    url = lookup_url(code)
    reserve()
    data = request_json(url,timeout=25,headers={"User-Agent":"PriceRadarUSA/0.9 private beta (https://github.com/elielcruz997/priceradar-usa)"})
    return normalize(data,code)
