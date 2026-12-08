"""Local-only fictional grocery prototype. Never imported by hosted.py."""
import json
from pathlib import Path
from urllib.parse import parse_qs
from wsgiref.simple_server import make_server

from kroger_contract import location_query, product_query
from kroger_response import normalize_locations, normalize_products

ROOT = Path(__file__).resolve().parent
STORES = {"data": [
    {"locationId": "00000001", "name": "Fictional Store A", "address": {"zipCode": "45044"}},
    {"locationId": "00000002", "name": "Fictional Store B", "address": {"zipCode": "45044"}},
]}
ASSETS = {"/": ("kroger_preview.html", "text/html"),
          "/preview.css": ("kroger_preview.css", "text/css"),
          "/preview.js": ("kroger_preview.js", "text/javascript")}


def application(environ, start_response):
    def respond(status, body, mime="application/json"):
        start_response(status, [("Content-Type", mime + "; charset=utf-8"),
                                ("Content-Length", str(len(body))), ("Cache-Control", "no-store"),
                                ("X-Content-Type-Options", "nosniff"),
                                ("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")])
        return [body]

    def data(rows):
        return respond("200 OK", json.dumps(rows, allow_nan=False).encode())

    if environ.get("REQUEST_METHOD") != "GET":
        return respond("405 Method Not Allowed", b"{}")
    path = environ.get("PATH_INFO")
    if path in ASSETS:
        filename, mime = ASSETS[path]
        return respond("200 OK", (ROOT / filename).read_bytes(), mime)
    try:
        raw = environ.get("QUERY_STRING", "")
        if len(raw) > 1024:
            raise ValueError()
        params = parse_qs(raw, keep_blank_values=True, max_num_fields=2)
        if path == "/fixtures/locations":
            if set(params) != {"zip"} or len(params["zip"]) != 1:
                raise ValueError()
            zip_code = params["zip"][0]
            location_query(zip_code)
            return data(normalize_locations(STORES) if zip_code == "45044" else [])
        if path == "/fixtures/products":
            if set(params) != {"store", "term"} or any(len(v) != 1 for v in params.values()):
                raise ValueError()
            store, term = params["store"][0], params["term"][0]
            product_query(term, store)
            if store not in ("00000001", "00000002"):
                raise ValueError()
            rows = [
                {"productId": "0000000000001", "description": "Fictional milk",
                 "items": [{"itemId": "0000000000001", "size": "1 gal", "soldBy": "unit",
                            "price": {"regular": 4.99, "promo": 3.49} if store == "00000001" else {"regular": 5.29},
                            "fulfillment": {"instore": True}}]},
                {"productId": "0000000000002", "description": "Fictional apples",
                 "items": [{"itemId": "0000000000002", "size": "Variable weight", "soldBy": "weight",
                            "price": {"regularPerUnitEstimate": 2.49},
                            "inventory": {"stockLevel": "TEMPORARILY_OUT_OF_STOCK"}}]},
            ]
            rows = [r for r in rows if term.lower().strip() in r["description"].lower()]
            return data(normalize_products({"data": rows}, store))
    except ValueError:
        return respond("400 Bad Request", b"{}")
    return respond("404 Not Found", b"{}")


if __name__ == "__main__":
    with make_server("127.0.0.1", 8766, application) as server:
        print("Fictional preview: http://127.0.0.1:8766", flush=True)
        server.serve_forever()
