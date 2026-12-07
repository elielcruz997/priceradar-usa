import base64
import json
import os
import shutil
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch
from hosted import application, app

PASSWORD = "a-private-test-password-12345"
class HostedTests(unittest.TestCase):
    def call(self, path, query="", auth=True, method="GET", cross_site=False):
        env = {"PATH_INFO": path, "QUERY_STRING": query, "REQUEST_METHOD": method}
        if auth:
            env["HTTP_AUTHORIZATION"] = "Basic " + base64.b64encode(("beta:" + PASSWORD).encode()).decode()
        if cross_site:
            env["HTTP_SEC_FETCH_SITE"] = "cross-site"
        result = []
        with patch.dict(os.environ, {"PRICERADAR_BETA_PASSWORD": PASSWORD}):
            body = b"".join(application(env, lambda status, headers: result.append((status, dict(headers)))))
        return result[0], body
    def test_health(self):
        self.assertEqual(self.call("/health", auth=False)[0][0], "200 OK")
    def test_auth(self):
        self.assertTrue(self.call("/", auth=False)[0][0].startswith("401"))
    def test_home(self):
        status, body = self.call("/")
        self.assertEqual(status[0], "200 OK")
        self.assertIn(b"PriceRadar", body)
        self.assertIn("Content-Security-Policy", status[1])
    def test_v013_home_and_theme_are_private(self):
        status, body = self.call("/")
        self.assertIn(b"v0.13", body)
        self.assertIn(b'aria-pressed="false"', body)
        self.assertIn(b'src="/theme.js"', body)
        for path in ("/hosted.css", "/hosted.js", "/theme.js"):
            self.assertEqual(self.call(path, auth=False)[0][0], "401 Unauthorized")
            headers, asset = self.call(path)
            self.assertEqual(headers[0], "200 OK")
            self.assertTrue(asset)
            self.assertEqual(headers[1]["Cache-Control"], "no-store")
        self.assertIn("script-src 'self'", status[1]["Content-Security-Policy"])

    @unittest.skipUnless(shutil.which("node"), "Node.js not installed")
    def test_hosted_javascript(self):
        root = Path(__file__).resolve().parent
        for path in ("hosted.js", "theme.js"):
            subprocess.run(["node", "--check", path], cwd=root, check=True)
        subprocess.run(["node", "--test", "test_theme.js"], cwd=root, check=True)

    def test_no_writes(self):
        self.assertTrue(self.call("/api/tracks", method="POST")[0][0].startswith("405"))
    def test_no_shared_watchlist(self):
        self.assertTrue(self.call("/api/tracks")[0][0].startswith("404"))
    def test_validation(self):
        self.assertTrue(self.call("/api/search", "q=Sony&zip=123")[0][0].startswith("400"))
    def test_cross_site(self):
        self.assertTrue(self.call("/api/search", "q=Sony", cross_site=True)[0][0].startswith("403"))
    def test_search_does_not_expose_tracking(self):
        with patch.object(app, "can_fetch", return_value=True), patch.object(app, "search", return_value={"offers":[{"trackable": True}], "sources":[]}):
            status, body = self.call("/api/search", "q=Sony")
        self.assertEqual(status[0], "200 OK")
        self.assertFalse(json.loads(body)["offers"][0]["trackable"])

if __name__ == "__main__":
    unittest.main()
