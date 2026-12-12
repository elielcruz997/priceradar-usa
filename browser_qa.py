"""Real-browser release smoke checks; no production credentials or network lookups."""
import os
import re
import secrets
import threading
from pathlib import Path
from wsgiref.simple_server import make_server

# Set before importing the application. No live provider or account service.
os.environ["PRICERADAR_DEMO"] = "1"
os.environ["PRICERADAR_BETA_PASSWORD"] = secrets.token_urlsafe(32)
os.environ.pop("SUPABASE_URL", None)
os.environ.pop("SUPABASE_PUBLISHABLE_KEY", None)

from hosted import application
from playwright.sync_api import sync_playwright, expect

RELEASE = Path(__file__).with_name("VERSION").read_text(encoding="utf-8").strip()
PAGES = ("/", "/history.html", "/planner.html", "/basket.html", "/account.html")


def check(browser, base_url, name, viewport, mobile=False):
    context = browser.new_context(
        viewport=viewport, is_mobile=mobile, has_touch=mobile,
        device_scale_factor=2 if mobile else 1,
        http_credentials={"username": "beta",
                          "password": os.environ["PRICERADAR_BETA_PASSWORD"],
                          "origin": base_url},
        reduced_motion="reduce",
        color_scheme="dark",
    )
    # Prevent any external image/API access, even if a future page changes.
    def restrict(route):
        if route.request.url.startswith(base_url + "/"):
            route.continue_()
        else:
            route.abort()
    context.route("**/*", restrict)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        # Visit all five pages via the actual navigation links. Check layout,
        # active state and light/dark theme persistence, not just HTML markup.
        page.goto(base_url + "/")
        expect(page.locator("#beta-status")).to_contain_text("fictional", ignore_case=True)
        for theme in ("light", "dark"):
            # theme.js binds its selector at DOMContentLoaded. A visible select
            # can precede that event while deferred page scripts load.
            page.wait_for_load_state("domcontentloaded")
            page.locator("#theme").select_option(theme)
            expect(page.locator("html")).to_have_attribute("data-theme", theme)
            assert page.evaluate("localStorage.getItem('priceradar-theme-v1')") == theme
            for path in PAGES:
                link = page.locator(f'.primary-nav a[href="{path}"]')
                link.click()
                expect(page.locator(".primary-nav a[aria-current=page]")).to_have_attribute("href", path)
                expect(page.locator("html")).to_have_attribute("data-theme", theme)
                expect(page.locator("main h1")).to_be_visible()
                expect(page.locator(".brand small")).to_contain_text("v" + RELEASE)
                expect(page.locator("footer")).to_contain_text("PriceRadar USA " + RELEASE)
                # Validate actual painted palette and WCAG text contrast.
                palette = page.evaluate("""() => {
                    const css = (selector, property) => getComputedStyle(document.querySelector(selector))[property];
                    const ratio = (a,b) => {
                        const luminance = value => value.match(/\\d+(?:\\.\\d+)?/g).slice(0,3).map(Number)
                            .map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
                            .reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
                        const x=luminance(a),y=luminance(b);
                        return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
                    };
                    const active=".primary-nav a[aria-current=page]";
                    return {body:css("body","backgroundColor"),header:css(".site-header","backgroundColor"),
                      panel:css(".panel","backgroundColor"),accent:getComputedStyle(document.documentElement).getPropertyValue("--green").trim(),
                      ratios:[ratio(css("body","color"),css("body","backgroundColor")),
                              ratio(css(".brand","color"),css(".site-header","backgroundColor")),
                              ratio(css(".brand small","color"),css(".site-header","backgroundColor")),
                              ratio(css(active,"color"),css(active,"backgroundColor")),
                              ratio(css(".theme-control select","color"),css(".theme-control select","backgroundColor"))]};
                }""")
                assert palette["body"] == ("rgb(240, 244, 249)" if theme == "light" else "rgb(11, 18, 32)"), palette
                assert palette["header"] == ("rgb(255, 255, 255)" if theme == "light" else "rgb(17, 29, 49)"), palette
                assert palette["panel"] == ("rgb(255, 255, 255)" if theme == "light" else "rgb(23, 36, 58)"), palette
                assert palette["accent"] == ("#2563eb" if theme == "light" else "#93b4ff"), palette
                assert min(palette["ratios"]) >= 4.5, (name, path, theme, palette)
                expect(page.locator('meta[name="theme-color"]')).to_have_attribute("content", "#ffffff" if theme == "light" else "#111d31")

                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"{name}: horizontal overflow on {path} ({theme})"
                if mobile:
                    nav = page.locator(".primary-nav")
                    assert nav.evaluate("(el) => getComputedStyle(el).position") == "fixed"
                    assert link.bounding_box()["height"] >= 44, f"{name}: undersized navigation target"
                    page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                    assert nav.bounding_box()["y"] >= 0
                    assert nav.bounding_box()["y"] + nav.bounding_box()["height"] <= viewport["height"] + 1
            expect(page.locator("#account-status")).to_contain_text("not connected")
            expect(page.locator("#auth-panel")).to_be_hidden()
            page.locator('.primary-nav a[href="/"]').click()

        # Actual HTTP request to the local fictional provider; no mocked
        # response for search, and no data from real retailers.
        page.locator("#query").fill("Sony")
        if mobile:
            assert page.locator(".primary-nav").evaluate("(el) => getComputedStyle(el).position") == "fixed", f"{name}: navigation moved while typing"
            page.locator("#search-button").tap()
        else:
            page.locator("#search-button").click()
        expect(page.locator("#search-status")).to_contain_text("fictional demo")
        expect(page.locator("#metric-count")).to_have_text("1")
        expect(page.locator("#metric-total")).to_have_text("$279.00")
        expect(page.locator("#offers")).to_contain_text("Sample Sony")
        expect(page.locator("#offers .lowest-total-note")).to_have_text("Demo lowest known total")
        expect(page.locator("#more-offers")).to_be_hidden()
        # Verify accessible price names in the real browser in both layouts.
        for label in ("Item", "Shipping", "Total"):
            cell = page.locator("#offers").get_by_role("cell", name=re.compile("^" + label + ": "))
            expect(cell).to_have_count(1)
            expect(cell).to_have_accessible_name(label + ": " + cell.locator("strong").inner_text())
        expect(page.locator("#offers").get_by_role("cell", name="Total: $279.00", exact=True)).to_be_visible()
        expect(page.locator("#results-title")).to_be_focused()
        if mobile:
            expect(page.locator("#offers .mobile-price-label").first).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"{name}: search overflow"
        else:
            expect(page.locator("#offers .mobile-price-label").first).to_be_hidden()
        page.locator("#result-filters summary").click()
        if mobile:
            for selector in ("#retailer", "#match", "#condition-filter", "#max-price", "#sort"):
                control = page.locator(selector)
                bounds = control.bounding_box()
                label = control.locator("..").bounding_box()
                assert bounds["height"] >= 44, f"{name}: small filter {selector}"
                assert abs(bounds["width"] - label["width"]) <= 2, f"{name}: narrow filter {selector}"
            assert page.locator("#known-total").locator("..").bounding_box()["height"] >= 44
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.locator("#retailer").select_option("bestbuy")
        expect(page.locator("#metric-count")).to_have_text("0")
        expect(page.locator("#offer-wrap")).to_be_hidden()
        reset = page.locator("#reset-filters")
        expect(reset).to_be_visible()
        if mobile:
            assert reset.bounding_box()["height"] >= 44
            reset.tap()
        else:
            reset.focus()
            reset.press("Enter")
        expect(reset).to_be_hidden()
        expect(page.locator("#result-filters summary")).to_be_focused()
        expect(page.locator("#retailer")).to_have_value("")
        expect(page.locator("#metric-count")).to_have_text("1")
        expect(page.locator("#offer-wrap")).to_be_visible()
        # Validate ZIP locally, without a new retailer call.
        page.locator("#pickup").check()
        page.locator("#search-button").click()
        expect(page.locator("#form-error")).to_contain_text("five-digit US ZIP")
        expect(page.locator("#zip")).to_be_focused()
        expect(page.locator("#zip")).to_have_attribute("aria-invalid", "true")
        expect(page.locator("#zip")).to_have_accessible_description(
            "Enter a five-digit US ZIP code to look for pickup or shipping.")
        # Editing an unrelated field must not clear the ZIP error.
        page.locator("#query").fill("Sony headphones")
        expect(page.locator("#zip")).to_have_attribute("aria-invalid", "true")
        page.locator("#zip").fill("55423")
        expect(page.locator("#form-error")).to_be_hidden()
        expect(page.locator("#zip")).not_to_have_attribute("aria-invalid", "true")
        expect(page.locator("#zip")).not_to_have_attribute("aria-describedby", "form-error")
        # A whitespace-only product passes native length checks but not trim validation.
        page.locator("#query").fill("  ")
        page.locator("#search-button").click()
        expect(page.locator("#query")).to_be_focused()
        expect(page.locator("#query")).to_have_attribute("aria-invalid", "true")
        expect(page.locator("#query")).to_have_accessible_description(
            "Enter a product name or GTIN (2–100 characters).")
        page.locator("#query").fill("Sony")
        expect(page.locator("#form-error")).to_be_hidden()
        expect(page.locator("#query")).not_to_have_attribute("aria-invalid", "true")
        page.locator('.primary-nav a[href="/planner.html"]').click()
        line = page.locator(".planner-line").first
        line.get_by_label("Product / exact variant").fill("Sample milk")
        line.get_by_label("Total contents per package", exact=True).fill("1 gal")
        line.get_by_label("I verified the total contents per package").check()
        line.get_by_label("USD per package").nth(0).fill("3.49")
        line.get_by_label("USD per package").nth(1).fill("4.99")
        for quote in line.get_by_label("Quote is for this exact package / variant").all():
            quote.check()
        page.locator("#volume-unit").select_option("gal")
        expect(line).to_contain_text("$3.49 / gal")
        page.locator("#trip-a").fill("2")
        page.locator("#trip-budget").fill("4")
        expect(page.locator("#optimizer-status")).to_contain_text("$4.99")
        expect(page.locator("#optimizer-plan")).to_contain_text("$0.99 over budget")
        page.locator("#trip-a").fill("0")
        expect(page.locator("#optimizer-status")).to_contain_text("$3.49")
        expect(page.locator("#optimizer-plan")).to_contain_text("$0.51 remaining")
        with page.expect_download() as downloaded:
            page.locator("#planner-export").click()
        assert downloaded.value.suggested_filename == "priceradar-shopping-list.txt"
        assert downloaded.value.path().read_text(encoding="utf-8").strip() == "1 × Sample milk — 1 gal"
        expect(page.locator("#optimizer-plan")).to_contain_text("Store B — $4.99")
        expect(page.locator("#optimizer-plan")).to_contain_text("No complete two-store option")
        page.locator("#planner-add").click()
        second = page.locator(".planner-line").nth(1)
        second.get_by_label("Product / exact variant").fill("Sample bread")
        second.get_by_label("USD per package").nth(0).fill("5")
        second.get_by_label("USD per package").nth(1).fill("1")
        for quote in second.get_by_label("Quote is for this exact package / variant").all():
            quote.check()
        expect(page.locator("#optimizer-status")).to_contain_text("$4.49")
        expect(page.locator("#optimizer-plan")).to_contain_text("Store A + Store B — $4.49")
        expect(page.locator("#optimizer-plan")).to_contain_text("Store B — $5.99")
        page.locator("#trip-a").fill("2")
        expect(page.locator("#optimizer-status")).to_contain_text("$5.99")
        expect(page.locator("#optimizer-plan")).to_contain_text("Store A + Store B — $6.49")
        expect(page.locator("#optimizer-plan")).to_contain_text("$0.50 more")
        expect(page.locator("#optimizer-plan")).to_contain_text("Two-store break-even: $1.50")
        page.locator("#trip-combined").fill("1.50")
        expect(page.locator("#optimizer-status")).to_contain_text("$5.99")
        expect(page.locator("#optimizer-plan")).to_contain_text("Same estimated total")
        page.locator("#trip-combined").fill("0")
        expect(page.locator("#optimizer-status")).to_contain_text("$4.49")
        page.locator("#trip-combined").fill("-1")
        expect(page.locator("#optimizer-status")).to_contain_text("Enter valid trip costs")
        page.locator("#trip-combined").fill("")
        expect(page.locator("#optimizer-status")).to_contain_text("$5.99")
        page.locator("#trip-combined").fill("0")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.locator("#planner-clear").click()
        expect(page.locator("#trip-combined")).to_have_value("")
        expect(page.locator("#optimizer-status")).to_contain_text("No complete")
        line = page.locator(".planner-line").first
        line.get_by_label("Product / exact variant").fill("Sample rice")
        expect(page.locator("#optimizer-plan")).to_contain_text("1 of 1 item lines need")
        line.get_by_label("Packages needed").fill("3")
        line.get_by_label("USD per package").nth(0).fill("1")
        line.get_by_label("USD per package").nth(1).fill("2")
        for quote in line.get_by_label("Quote is for this exact package / variant").all():
            quote.check()
        page.locator("#trip-a").fill("3")
        page.locator("#trip-b").fill("3")
        page.locator("#trip-combined").fill("0")
        expect(page.locator("#optimizer-status")).to_contain_text("$6.00")
        expect(page.locator("#optimizer-plan")).not_to_contain_text("item lines need")
        page.locator("#trip-split").check()
        expect(page.locator("#optimizer-status")).to_contain_text("$4.00")
        expect(page.locator("#optimizer-plan")).to_contain_text("2 × Sample rice — Store A")
        expect(page.locator("#optimizer-plan")).to_contain_text("1 × Sample rice — Store B")
        expect(page.locator("#optimizer-plan")).to_contain_text("Store A shopping list — $2.00 in items")
        expect(page.locator("#optimizer-plan")).to_contain_text("Store B shopping list — $2.00 in items")
        page.locator("#planner-clear").click()
        expect(page.locator("#trip-split")).not_to_be_checked()
        assert not errors, f"{name}: page errors: {errors}"
        print(f"PASS {name}: both themes, five-page navigation, demo search, filters, ZIP validation", flush=True)
    finally:
        context.close()


def main():
    with make_server("127.0.0.1", 0, application) as server:
        base_url = f"http://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                # Confirm the real WSGI server is protected without credentials.
                request = pw.request.new_context()
                try:
                    assert request.get(base_url + "/health").status == 200
                    assert request.get(base_url + "/").status == 401
                    assert request.get(base_url + "/hosted.js").status == 401
                finally:
                    request.dispose()
                for engine in (pw.chromium, pw.webkit):
                    browser = engine.launch(headless=True)
                    try:
                        check(browser, base_url, engine.name + " desktop",
                              {"width": 1280, "height": 900})
                        check(browser, base_url, engine.name + " phone",
                              {"width": 390, "height": 844}, mobile=True)
                        check(browser, base_url, engine.name + " narrow phone",
                              {"width": 320, "height": 568}, mobile=True)
                    finally:
                        browser.close()
        finally:
            server.shutdown()
            thread.join(timeout=5)


if __name__ == "__main__":
    main()
