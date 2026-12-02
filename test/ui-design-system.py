from playwright.sync_api import sync_playwright, expect
BASE = "http://localhost:3100"
with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (390, 768, 1440):
        page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
        page.goto(BASE + "/site/home.html")
        footer = page.locator(".ds-footer-inner")
        expect(footer).to_have_count(1)
        home_width = footer.evaluate("(el) => Math.round(el.getBoundingClientRect().width)")
        home_gutter = footer.evaluate("(el) => getComputedStyle(el).paddingLeft")
        home_links = footer.locator("nav a").all_text_contents()
        for path in ("/site/kiem-tra.html", "/site/report.html"):
            page.goto(BASE + path)
            expect(page.locator(".ds-footer-inner")).to_have_count(1)
            assert page.locator(".ds-footer-inner nav a").all_text_contents() == home_links
            for selector in (".top .in", ".k-main", ".ds-footer-inner"):
                el = page.locator(selector)
                assert abs(el.evaluate("(el) => Math.round(el.getBoundingClientRect().width)") - home_width) <= 1, (path,width,selector)
                assert el.evaluate("(el) => getComputedStyle(el).paddingLeft") == home_gutter, (path,width,selector)
            page.keyboard.press("Tab")
            expect(page.locator(".ds-skip")).to_be_focused()
            page.keyboard.press("Enter")
            expect(page.locator("main")).to_be_focused()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (path,width)
        page.emulate_media(media="print")
        assert page.locator(".k-page").evaluate("(el) => getComputedStyle(el).overflow") == "visible"
        expect(page.locator(".top")).to_be_hidden()
        expect(page.locator(".hc-footer")).to_be_hidden()
        expect(page.locator(".ds-skip")).to_be_hidden()
        page.close()
    browser.close()
print("Cross-page footer, responsive geometry, keyboard and print checks passed.")
