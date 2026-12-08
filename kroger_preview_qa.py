"""Actual browser tests of the isolated, fictional store selection interface."""
import threading
from wsgiref.simple_server import make_server
from playwright.sync_api import sync_playwright, expect
from kroger_preview import application


def check(browser, url, mobile):
    context = browser.new_context(viewport={"width": 320 if mobile else 1280,
                                            "height": 568 if mobile else 900},
                                  is_mobile=mobile, has_touch=mobile)
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url + "/") else route.abort())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        page.goto(url)
        expect(page.locator(".notice")).to_contain_text("Fictional data only")
        page.locator("#store-form button").click()
        expect(page.locator("#zip")).to_be_focused()
        page.locator("#zip").fill("45044")
        page.locator("#store-form button").click()
        expect(page.locator("#store-status")).to_contain_text("2 fictional stores")
        expect(page.locator("#store")).to_be_focused()
        page.locator("#product-form button").click()
        expect(page.locator("#product-status")).to_contain_text("Select a sample store")
        page.locator("#store").select_option("00000001")
        page.locator("#term").fill("milk")
        page.locator("#product-form button").click()
        expect(page.locator("#results")).to_contain_text("$4.99")
        expect(page.locator("#results")).to_contain_text("$3.49")
        expect(page.locator("#results")).to_contain_text("not stock confirmation")
        expect(page.locator("#results-title")).to_be_focused()
        page.locator("#store").select_option("00000002")
        expect(page.locator("#results article")).to_have_count(0)
        page.locator("#product-form button").click()
        expect(page.locator("#results")).to_contain_text("$5.29")
        expect(page.locator("#results")).not_to_contain_text("$3.49")
        page.locator("#term").fill("apples")
        page.locator("#product-form button").click()
        expect(page.locator("#results")).to_contain_text("Temporarily out of stock")
        expect(page.locator("#results")).to_contain_text("$2.49")
        expect(page.locator("#results")).to_contain_text("Not reported")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.locator("#zip").fill("99999")
        expect(page.locator("#results article")).to_have_count(0)
        expect(page.locator("#product-form")).to_be_hidden()
        page.locator("#store-form button").click()
        expect(page.locator("#store-status")).to_contain_text("No fictional stores")
        assert not errors, errors
    finally:
        context.close()


if __name__ == "__main__":
    with make_server("127.0.0.1", 0, application) as server:
        url = f"http://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                for engine in (pw.chromium, pw.webkit):
                    browser = engine.launch()
                    try:
                        for mobile in (False, True):
                            check(browser, url, mobile)
                            print(f"PASS fictional grocery {engine.name} {'mobile' if mobile else 'desktop'}", flush=True)
                    finally:
                        browser.close()
        finally:
            server.shutdown()
            thread.join(timeout=5)
