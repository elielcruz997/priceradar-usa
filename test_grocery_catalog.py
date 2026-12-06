import tempfile, sqlite3, unittest
from pathlib import Path
from unittest.mock import patch
from grocery_catalog import search, terms, CatalogUnavailable
from test_hosted import HostedTests

class CatalogTests(unittest.TestCase):
    def test_local_search_fixture(self):
        with tempfile.TemporaryDirectory() as td:
            path=Path(td)/"test.sqlite"
            with sqlite3.connect(path) as db:
                db.executescript("""CREATE TABLE products(gtin,code,name,brand,quantity,fdc);
                    CREATE VIRTUAL TABLE product_search USING fts5(name,brand,content='products',content_rowid='rowid');
                    CREATE TABLE metadata(key,value);""")
                db.executemany("INSERT INTO products VALUES (?,?,?,?,?,?)",[
                    ("00813305015736","0813305015736","Fixture bread","Organic","500 g",1),
                    ("03017620422003","3017620422003","Peanut butter","Fixture","100 g",2)])
                db.executemany("INSERT INTO metadata VALUES (?,?)",[("release","fixture"),("source","fixture"),("license","CC0 1.0"),("count","2")])
                db.execute("INSERT INTO product_search(product_search) VALUES('rebuild')")
            db.close()
            result=search("organic bre",path)
            self.assertEqual(len(result["items"]),1)
            self.assertEqual(result["items"][0]["gtin"],"00813305015736")
            self.assertIsNone(result["items"][0]["image_url"])
            self.assertEqual(result["license"],"CC0 1.0")
            self.assertEqual(search("milk",path)["items"],[])
            self.assertEqual(terms('bread" OR "*'),'"bread"* AND "or"*')
            self.assertEqual([p["gtin"] for p in search('bread" OR "*',path)["items"]],["00813305015736"])
            self.assertEqual(search('bread" OR "peanut',path)["items"],[])
            with self.assertRaises(CatalogUnavailable):search("bread",Path(td)/"missing")
    def test_query_validation(self):
        self.assertEqual(terms("bread & butter"),'"bread"* AND "butter"*')
        for bad in ("","x","a\nb"," "*20,"***"):
            with self.assertRaises(ValueError):terms(bad)
    def test_route_permissions(self):
        c=HostedTests()
        with patch("hosted.grocery_catalog.search",return_value={"items":[]}) as lookup:
            self.assertEqual(c.call("/api/grocery-catalog","q=bread",auth=False)[0][0],"401 Unauthorized")
            self.assertEqual(c.call("/api/grocery-catalog","q=bread",cross_site=True)[0][0],"403 Forbidden")
            self.assertEqual(c.call("/api/grocery-catalog","q=bread&zip=98118")[0][0],"400 Bad Request")
            self.assertEqual(c.call("/api/grocery-catalog","q=bread",method="POST")[0][0],"405 Method Not Allowed")
            lookup.assert_not_called()
            self.assertEqual(c.call("/api/grocery-catalog","q=bread")[0][0],"200 OK")
            lookup.assert_called_once_with("bread")
        with patch("hosted.grocery_catalog.search",side_effect=CatalogUnavailable("Unavailable")):
            self.assertEqual(c.call("/api/grocery-catalog","q=bread")[0][0],"503 Service Unavailable")
