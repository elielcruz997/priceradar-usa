"""Opt-in live smoke test. Never run from routine unittest discovery."""
from time import sleep
import open_prices

def main():
    sample = open_prices.lookup()
    rows = sample["rows"]
    if not rows:
        raise SystemExit("FAIL: no eligible real US packaged-product observations")
    first = rows[0]
    print("US/USD observations:", len(rows), "partial:", sample["partial"], flush=True)
    print("Example:", first["product_code"], first["day"], first["cents"], "USD cents", flush=True)
    # Check the documented pre-production response shape before production lookup.
    preprod = open_prices.request_json(open_prices.exact_url(first["product_code"],"https://prices.openfoodfacts.net/api/v1/prices"),timeout=15,headers=open_prices.HEADERS)
    if not isinstance(preprod.get("items"),list):
        raise SystemExit("FAIL: unexpected staging response")
    sleep(3.1)
    exact = open_prices.lookup(first["product_code"])
    if not exact["rows"] or not all(r["gtin"] == first["gtin"] for r in exact["rows"]):
        raise SystemExit("FAIL: exact GTIN lookup returned no matching records")
    print("PASS: live exact GTIN lookup returned", len(exact["rows"]), "US observations", flush=True)

if __name__ == "__main__":
    main()
