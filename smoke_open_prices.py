"""Independent live checks; a known real barcode does not depend on sample discovery."""
import sys
import open_prices
import grocery_catalog

def main(mode):
    if mode=="discovery":
        sample=open_prices.lookup()
        if not sample["rows"]:raise SystemExit("FAIL: no eligible real US packaged-product observations")
        print("PASS: recent US/USD observations",len(sample["rows"]),"partial:",sample["partial"],flush=True)
    elif mode=="exact":
        code="0813305015736"
        result=open_prices.lookup(code)
        if not result["rows"] or not all(r["gtin"]==open_prices.canonical(code) for r in result["rows"]):
            raise SystemExit("FAIL: exact GTIN lookup returned no matching records")
        print("PASS: exact live US GTIN lookup",len(result["rows"]),"observations",flush=True)
    elif mode=="catalog":
        catalog=grocery_catalog.search("Cheerios")
        if catalog["catalog_count"]<120000 or not catalog["items"]:
            raise SystemExit("FAIL: expanded USDA catalog missing")
        print("PASS: local USDA name search",catalog["catalog_count"],"US products",flush=True)
        for query in ("milk","peanut butter","bread"):
            matches=grocery_catalog.search(query)["items"]
            if not matches:raise SystemExit("FAIL: no results for "+query)
            print("PASS:",query,len(matches),"candidates",flush=True)
    else:raise SystemExit("Specify discovery, exact or catalog")

if __name__=="__main__":
    main(sys.argv[1])
