"""Offline Kroger API request contract. No HTTP, credentials, or live activation.

Based on public Locations 1.2.3 and Products 1.3.0 OpenAPI specifications.
Use fictional fixtures only until explicit comparison permission is verified.
"""
import re

PRODUCT_SCOPE = "product.compact"
TOKEN_PATH = "/v1/connect/oauth2/token"
LOCATION_PATH = "/v1/locations"
PRODUCT_PATH = "/v1/products"


def location_query(zip_code, radius=10, limit=5):
    """Build parameters for an eventual user-initiated store selection."""
    if not isinstance(zip_code, str) or not re.fullmatch(r"[0-9]{5}", zip_code):
        raise ValueError("Provide a five-digit US ZIP code.")
    if type(radius) is not int or not 1 <= radius <= 100:
        raise ValueError("Radius must be 1–100 miles.")
    if type(limit) is not int or not 1 <= limit <= 200:
        raise ValueError("Location limit must be 1–200.")
    return {"filter.zipCode.near": zip_code, "filter.radiusInMiles": radius,
            "filter.limit": limit}


def _location(location_id):
    if not isinstance(location_id, str) or not re.fullmatch(r"[0-9]{8}", location_id):
        raise ValueError("Select a valid eight-digit store ID.")
    return {"filter.locationId": location_id}


def product_query(term, location_id, limit=10):
    """Require a selected store for pricing; terms are fuzzy candidates only."""
    if not isinstance(term, str) or any(ord(c) < 32 for c in term):
        raise ValueError("Invalid product search term.")
    term = " ".join(term.split())
    if not 3 <= len(term) <= 100 or len(term.split()) > 8:
        raise ValueError("Search with 3–100 characters and up to eight words.")
    if type(limit) is not int or not 1 <= limit <= 50:
        raise ValueError("Product limit must be 1–50.")
    return {**_location(location_id), "filter.term": term, "filter.limit": limit}


def product_detail_request(product_id, location_id):
    """Use a provider-returned ID verbatim, not a guessed barcode conversion.

    The list endpoint's filter.productId ignores other parameters according
    to the spec. The details endpoint explicitly supports a location filter.
    """
    if not isinstance(product_id, str) or not re.fullmatch(r"[0-9]{13}", product_id):
        raise ValueError("Provide a 13-digit Kroger product ID.")
    return f"{PRODUCT_PATH}/{product_id}", _location(location_id)
