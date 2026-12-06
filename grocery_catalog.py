"""Read-only local USDA CC0 product index, independent of price history."""
from contextlib import closing
import re
import sqlite3
from pathlib import Path
from providers import ProviderError
from open_prices import canonical

INDEX=Path(__file__).resolve().with_name("usda_catalog.sqlite")
SOURCE="U.S. Department of Agriculture, Agricultural Research Service, FoodData Central"
LICENSE="CC0 1.0"

class CatalogLimited(ProviderError):
    pass

class CatalogUnavailable(ProviderError):
    pass

def terms(query):
    if not isinstance(query,str) or not 2 <= len(query) <= 80 or any(ord(c)<32 for c in query):
        raise ValueError("Enter a grocery product name (2–80 characters).")
    words=re.findall(r"[^\W_]+",query.casefold(),re.UNICODE)
    if not words or len(words)>12:
        raise ValueError("Enter up to 12 grocery search words.")
    return " AND ".join('"'+w+'"*' for w in words)

def connect(path):
    path=Path(path).resolve()
    if not path.is_file():
        raise CatalogUnavailable("Local USDA catalog unavailable. Try recent observations instead.")
    db=sqlite3.connect(path.as_uri()+"?mode=ro&immutable=1",uri=True,timeout=2)
    db.execute("PRAGMA query_only=ON")
    return db

def search(query,path=None):
    expression=terms(query)
    try:
        with closing(connect(path if path is not None else INDEX)) as db:
            meta=dict(db.execute("SELECT key,value FROM metadata"))
            if meta.get("license")!=LICENSE or not meta.get("release") or not meta.get("source"):
                raise CatalogUnavailable("Catalog metadata unavailable.")
            rows=db.execute("""SELECT p.gtin,p.code,p.name,p.brand,p.quantity,p.fdc
                FROM product_search JOIN products p ON p.rowid=product_search.rowid
                WHERE product_search MATCH ? ORDER BY bm25(product_search), p.gtin LIMIT 20""",(expression,)).fetchall()
    except sqlite3.Error:
        raise CatalogUnavailable("Local USDA catalog unavailable. Try recent observations instead.") from None
    items=[]
    for gtin,code,name,brand,quantity,fdc in rows:
        try:
            if canonical(code)!=gtin:continue
        except (ValueError,TypeError):
            continue
        items.append({"gtin":gtin,"code":code,"name":name,"brand":brand,"quantity":quantity,
                      "image_url":None,"product_url":"https://fdc.nal.usda.gov/food-details/"+str(fdc)+"/nutrients"})
    return {"source":SOURCE,"license":LICENSE,"release":meta["release"],"source_url":meta["source"],
            "catalog_count":int(meta["count"]),"items":items,"partial":True}
