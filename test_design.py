from html.parser import HTMLParser
from pathlib import Path
import re
import shutil
import subprocess
import unittest
import test_hosted

ROOT = Path(__file__).resolve().parent
PAGES = {"/": "hosted.html", "/history.html": "history.html", "/planner.html": "planner.html", "/basket.html": "basket.html", "/account.html": "account.html"}

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.current = []
        self.nav_links = []
        self.in_nav = False
        self.scripts = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "id" in a:
            self.ids.append(a["id"])
        if tag == "nav":
            self.in_nav = True
        if tag == "a" and self.in_nav:
            self.nav_links.append(a.get("href"))
            if a.get("aria-current") == "page":
                self.current.append(a.get("href"))
        if tag == "script":
            self.scripts.append(a.get("src"))
    def handle_endtag(self, tag):
        if tag == "nav":
            self.in_nav = False

class DesignTests(unittest.TestCase):
    def test_consistent_navigation_and_theme(self):
        for route, filename in PAGES.items():
            with self.subTest(page=filename):
                parser = PageParser()
                parser.feed((ROOT / filename).read_text(encoding="utf-8"))
                self.assertEqual(len(parser.ids), len(set(parser.ids)))
                self.assertIn("theme", parser.ids)
                self.assertIn("main", parser.ids)
                self.assertEqual(parser.current, [route])
                self.assertEqual(set(parser.nav_links), set(PAGES))
                html = (ROOT / filename).read_text(encoding="utf-8")
                self.assertIn('class="primary-nav" aria-label="Main navigation"', html)
                self.assertEqual(html.count('class="nav-icon"'), 5)
                self.assertEqual(html.count('class="nav-short"'), 5)
                self.assertIn('viewport-fit=cover', html)
                self.assertEqual(parser.scripts[0], "/theme.js")
                self.assertEqual(parser.scripts.count("/theme.js"), 1)
                self.assertNotIn(None, parser.scripts)
    def test_private_design_assets_stay_protected(self):
        client = test_hosted.HostedTests()
        for path in (*PAGES, "/theme.js", "/hosted.css", "/app-icon.svg"):
            with self.subTest(path=path):
                self.assertEqual(client.call(path, auth=False)[0][0], "401 Unauthorized")
                status, body = client.call(path)
                self.assertEqual(status[0], "200 OK")
                self.assertEqual(status[1]["Cache-Control"], "no-store")
                self.assertIn("script-src 'self'", status[1]["Content-Security-Policy"])
                self.assertTrue(body)
    def test_release_labels_match_version(self):
        version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
        self.assertRegex(version, r"^[0-9]+\.[0-9]+(?:\.[0-9]+)?$")
        for filename in PAGES.values():
            with self.subTest(page=filename):
                html = (ROOT / filename).read_text(encoding="utf-8")
                self.assertEqual(re.findall(r"PRIVATE BETA · v([0-9.]+) · US / USD", html), [version])
                self.assertEqual(re.findall(r"<footer>PriceRadar USA ([0-9.]+) ·", html), [version])

    def test_home_structure(self):
        html = (ROOT / "hosted.html").read_text(encoding="utf-8")
        self.assertLess(html.index('id="search-form"'), html.index('id="search-results"'))
        self.assertLess(html.index('id="search-results"'), html.index('class="tool-section"'))
        self.assertIn('id="form-error" role="alert"', html)
        self.assertIn('id="results-title" tabindex="-1"', html)
        self.assertIn('id="result-filters"', html)
        self.assertEqual(html.count('class="tool-icon"'), 4)

    @unittest.skipUnless(shutil.which("node"), "Node.js not installed")
    def test_home_search_behavior(self):
        subprocess.run(["node", "--check", "hosted.js"], cwd=ROOT, check=True, timeout=15)
        subprocess.run(["node", "--test", "test_home_search.cjs"], cwd=ROOT, check=True, timeout=15)

    @unittest.skipUnless(shutil.which("node"), "Node.js not installed")
    def test_theme_behavior(self):
        subprocess.run(["node", "test_theme.cjs"], cwd=ROOT, check=True, timeout=15)

if __name__ == "__main__":
    unittest.main()
