from pathlib import Path
import shutil
import subprocess
import unittest
import test_hosted

ROOT = Path(__file__).resolve().parent

class BasketTests(unittest.TestCase):
    def test_basket_assets_require_beta_password(self):
        for path in ("/planner.html", "/planner.js", "/planner-core.js", "/basket.html", "/basket.js", "/basket-core.js", "/barcode-scan.js", "/history.html", "/history.js", "/history-core.js", "/open-history.js", "/grocery-core.js", "/manifest.webmanifest", "/app-icon.svg"):
            with self.subTest(path=path):
                client = test_hosted.HostedTests()
                self.assertEqual(client.call(path, auth=False)[0][0], "401 Unauthorized")
                status, body = client.call(path)
                self.assertEqual(status[0], "200 OK")
                self.assertEqual(status[1]["Cache-Control"], "no-store")
                self.assertTrue(body)
                self.assertIn("camera=(self)", status[1]["Permissions-Policy"])

    @unittest.skipUnless(shutil.which("node"), "Node.js not installed")
    def test_basket_calculations_and_scripts(self):
        for args in (["--check","basket.js"], ["--check","barcode-scan.js"], ["--check","hosted.js"], ["--check","account.js"], ["test_basket.cjs"], ["--check","history.js"], ["--check","open-history.js"], ["test_history.cjs"], ["test_grocery.cjs"], ["--check","planner.js"], ["test_planner.cjs"]):
            subprocess.run(["node", *args], cwd=ROOT, check=True, timeout=15)

if __name__ == "__main__":
    unittest.main()
