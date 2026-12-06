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
    sleep(3.1)
    exact = open_prices.lookup(first["product_code"])
    if not exact["rows"] or not all(r["gtin"] == first["gtin"] for r in exact["rows"]):
        raise SystemExit("FAIL: exact GTIN lookup returned no matching records")
    print("PASS: live exact GTIN lookup returned", len(exact["rows"]), "US observations", flush=True)

if __name__ == "__main__":
    main()
