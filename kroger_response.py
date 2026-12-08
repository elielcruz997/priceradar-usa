"""Offline normalization of synthetic Kroger response fixtures only.

No network requests, credentials, persistence, or hosted application imports.
Store context must come from the request, never inferred from national prices.
"""
from decimal import Decimal, InvalidOperation
import re

from kroger_contract import _location


def _text(value, limit=200):
    return value.strip()[:limit] if isinstance(value, str) else ""


def _digits(value, count):
    return isinstance(value, str) and re.fullmatch(r"[0-9]{%d}" % count, value) is not None


def _cents(value):
    # Reject bool, strings, non-finite, zero, negative and fractional cents.
    if type(value) not in (int, float, Decimal):
        return None
    try:
        n = Decimal(str(value))
        if not n.is_finite() or not 0 < n <= 100000:
            return None
        cents = n * 100
        return int(cents) if cents == cents.to_integral_value() else None
    except (InvalidOperation, ValueError, OverflowError):
        return None


def _object(value):
    return value if isinstance(value, dict) else {}


def _array(value):
    return value if isinstance(value, list) else []


def normalize_locations(payload):
    rows = []
    seen = set()
    for entry in _array(_object(payload).get("data"))[:200]:
        row = _object(entry)
        identity = row.get("locationId")
        if not _digits(identity, 8) or identity in seen:
            continue
        name = _text(row.get("name"))
        if not name:
            continue
        seen.add(identity)
        address = _object(row.get("address"))
        rows.append({
            "location_id": identity, "name": name, "chain": _text(row.get("chain")),
            "address": _text(address.get("addressLine1")),
            "city": _text(address.get("city")), "state": _text(address.get("state"), 2),
            "zip": address["zipCode"] if _digits(address.get("zipCode"), 5) else None,
        })
    return rows


def normalize_products(payload, location_id):
    _location(location_id)
    rows = []
    data = _object(payload).get("data")
    products = [data] if isinstance(data, dict) else _array(data)
    for entry in products[:50]:
        product = _object(entry)
        identity = product.get("productId")
        name = _text(product.get("description"))
        if not _digits(identity, 13) or not name:
            continue
        for raw in _array(product.get("items"))[:20]:
            item = _object(raw)
            item_id = item.get("itemId")
            if not _digits(item_id, 13):
                continue
            price = _object(item.get("price"))
            stock = _object(item.get("inventory")).get("stockLevel")
            if stock not in ("HIGH", "LOW", "TEMPORARILY_OUT_OF_STOCK"):
                stock = None
            fulfillment = _object(item.get("fulfillment"))
            sold_by = item.get("soldBy")
            rows.append({
                "location_id": location_id, "product_id": identity, "item_id": item_id,
                "title": name, "size": _text(item.get("size")),
                "sold_by": sold_by if sold_by in ("unit", "weight") else None,
                "regular_cents": _cents(price.get("regular")),
                "promo_cents": _cents(price.get("promo")),
                "regular_unit_estimate_cents": _cents(price.get("regularPerUnitEstimate")),
                "promo_unit_estimate_cents": _cents(price.get("promoPerUnitEstimate")),
                "stock_level": stock,
                "fulfillment": {k: fulfillment[k] if type(fulfillment.get(k)) is bool else None
                                for k in ("instore", "curbside", "delivery", "shiptohome")},
                "shipping_cents": None, "trackable": False,
            })
    return rows
