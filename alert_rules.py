"""Pure alert eligibility rules. No network, persistence, or delivery."""
from datetime import datetime, timedelta, timezone

def eligible_target_match(target, observation, source, now):
    """Only evaluate a fresh exact product/condition/market observation from an
    explicitly authorized source. Caller must supply trusted operator metadata;
    never construct source permission flags from public request fields."""
    if not all(source.get(key) is True for key in ("archive_allowed", "display_allowed", "alerts_allowed")):
        return False
    if not source.get("license_reference") or observation.get("source_id") != source.get("source_id"):
        return False
    valid_until = source.get("valid_until")
    observed_at = observation.get("observed_at")
    if not all(isinstance(v, datetime) and v.tzinfo is not None and v.utcoffset() is not None for v in (now, valid_until, observed_at)):
        return False
    if valid_until <= now or not now - timedelta(hours=24) <= observed_at <= now:
        return False
    if any(not target.get(key) or target.get(key) != observation.get(key) for key in ("gtin","condition","fulfillment","location_key")):
        return False
    if observation.get("currency") != "USD":
        return False
    price, limit = observation.get("item_cents"), target.get("target_cents")
    return type(price) is int and type(limit) is int and 0 <= price <= limit <= 100000000 and limit > 0
