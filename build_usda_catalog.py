"""Build a bounded read-only product index from an official USDA CSV archive."""
import csv, io, sqlite3, zipfile, sys, re, hashlib, json
from pathlib import Path
from open_prices import canonical

RELEASE="2026-04-30"
SOURCE="https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_csv_2026-04-30.zip"
LIMIT=120000
# Prioritize common shopping categories, then deterministically sample other GTINs.
COMMON=re.compile(r"\b(cheerios|milk|bread|rice|pasta|peanut butter|eggs|yogurt|coffee|oatmeal|cheese|juice|cereal|beans|chicken|soup|crackers|tortilla|butter|flour|sugar|tuna|water|applesauce)\b",re.I)

def clean(value,limit):
    return " ".join((value or "").split())[:limit]

def member(z,name):
    matches=[m for m in z.infolist() if Path(m.filename).name==name]
    if len(matches)!=1 or matches[0].file_size>1500000000:
        raise ValueError("Missing or oversized CSV "+name)
    return io.TextIOWrapper(z.open(matches[0]),encoding="utf-8-sig",newline="")

def build(archive,out):
    out=Path(out)
    if out.exists():out.unlink()
    with zipfile.ZipFile(archive) as z, sqlite3.connect(out) as db:
        db.execute("CREATE TABLE staging (fdc INTEGER PRIMARY KEY, name TEXT NOT NULL, published TEXT NOT NULL)")
        with member(z,"food.csv") as f:
            for r in csv.DictReader(f):
                if r.get("data_type")=="branded_food" and (r.get("fdc_id") or "").isdigit():
                    name=clean(r.get("description"),180)
                    if name:db.execute("INSERT OR REPLACE INTO staging VALUES (?,?,?)",(int(r["fdc_id"]),name,clean(r.get("publication_date"),10)))
        db.execute("CREATE TABLE candidates(gtin TEXT PRIMARY KEY, code TEXT, name TEXT, brand TEXT, quantity TEXT, fdc INTEGER, published TEXT, priority INTEGER, sample TEXT)")
        with member(z,"branded_food.csv") as f:
            for r in csv.DictReader(f):
                if r.get("market_country")!="United States" or not (r.get("fdc_id") or "").isdigit():continue
                try:gtin=canonical(r.get("gtin_upc"))
                except (ValueError,TypeError):continue
                fdc=int(r["fdc_id"])
                item=db.execute("SELECT name,published FROM staging WHERE fdc=?",(fdc,)).fetchone()
                if not item:continue
                name,published=item
                brand=clean(r.get("brand_name") or r.get("brand_owner"),100)
                qty=clean(r.get("package_weight"),80)
                priority=0 if COMMON.search(name+" "+brand) else 1
                sample=hashlib.sha256(gtin.encode()).hexdigest()[:16]
                db.execute("""INSERT INTO candidates VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(gtin) DO UPDATE SET code=excluded.code,name=excluded.name,brand=excluded.brand,quantity=excluded.quantity,fdc=excluded.fdc,published=excluded.published,priority=excluded.priority WHERE excluded.published>candidates.published OR (excluded.published=candidates.published AND excluded.fdc>candidates.fdc)""",(gtin,r["gtin_upc"],name,brand,qty,fdc,published,priority,sample))
        db.execute("CREATE TABLE products AS SELECT gtin,code,name,brand,quantity,fdc FROM candidates ORDER BY priority,sample LIMIT ?",(LIMIT,))
        db.execute("CREATE UNIQUE INDEX products_gtin ON products(gtin)")
        db.execute("CREATE VIRTUAL TABLE product_search USING fts5(name,brand,content='products',content_rowid='rowid')")
        db.execute("INSERT INTO product_search(product_search) VALUES('rebuild')")
        db.execute("CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT)")
        count=db.execute("SELECT count(*) FROM products").fetchone()[0]
        if count<120000:raise ValueError("Too few real US records")
        db.executemany("INSERT INTO metadata VALUES (?,?)",[("release",RELEASE),("source",SOURCE),("license","CC0 1.0"),("count",str(count))])
        db.execute("DROP TABLE staging");db.execute("DROP TABLE candidates");db.commit();db.execute("VACUUM")
        if db.execute("PRAGMA integrity_check").fetchone()[0]!="ok":raise ValueError("Index integrity failure")
    if out.stat().st_size>40000000:raise ValueError("Index exceeds 40 MB cap")
    print("USDA official download index:",count,"US products;",out.stat().st_size,"bytes; release",RELEASE,flush=True)

if __name__=="__main__":
    build(sys.argv[1],sys.argv[2])
