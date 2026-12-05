from playwright.sync_api import sync_playwright, expect
BASE = "http://localhost:3100"
jobs = [
    {"id": "fixture-done", "status": "done", "callsUsed": 9, "callsLimit": 12, "failures": 0, "usage": {"events": 2, "pricedEvents": 1, "inputTokens": 1000, "outputTokens": 500, "estimatedUsd": 0.0123, "componentEstimatedUsd": 0.0143, "pricedComponents": 4, "totalComponents": 6, "byEngine": {"openai": {"events": 2, "pricedComponents": 4, "componentEstimatedUsd": 0.0143}}, "missingSearchEvents": 1, "missingTokenEvents": 1}, "mail": {"status": "sent", "attempts": 2}, "budget": {"state": "reserved", "reservedMicrousd": 2000000, "limitMicrousd": 5000000, "reservations": 2}, "generationCoverage": {"eventsWithReferences": 1, "usageEvents": 2, "distinctGenerationIds": 3}},
    {"id": "fixture-failed", "status": "failed", "callsUsed": 2, "callsLimit": 12, "failures": 3, "errorCode": "<img src=x onerror=alert(1)>", "usage": None, "mail": None}
]
with sync_playwright() as p:
    browser = p.chromium.launch()
    for width, height in [(1440, 900), (768, 1024), (390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("**/api/hc?op=monitor", lambda route: route.fulfill(status=200, json={"jobs": jobs, "sample": {"terminalJobs": 2, "events": 2, "logicalCalls": 11, "pricedEvents": 1, "estimatedUsd": 0.0123, "unreconciledJobs": 1, "unknownJobs": 1, "missingUsageEvents": 9, "extraUsageEvents": 0, "unknownCallCountJobs": 0, "medianDurationMs": 1000, "completedDurationSamples": 1}, "health": {"alerts": [{"code": "quota_violation", "severity": "critical", "count": 1}, {"code": "usage_unavailable", "severity": "warning", "count": None}]}}))
        page.goto(BASE + "/hc-operations.html")
        expect(page.locator("#status")).to_contain_text("Cập nhật")
        expect(page.locator("#jobs tr")).to_have_count(2)
        expect(page.locator("#alerts")).to_be_visible()
        expect(page.locator("#sample")).to_contain_text("Usage 2/11")
        expect(page.locator("#sample")).to_contain_text("Thiếu usage: 9")
        expect(page.locator("#sample")).to_contain_text("Job thiếu đối soát: 2")
        expect(page.locator("#sample")).to_contain_text("không phải hóa đơn")
        expect(page.locator("#alert-list")).to_contain_text("Vượt hạn mức AI: 1")
        expect(page.locator("#alert-list")).to_contain_text("Không đủ dữ liệu usage")
        expect(page.locator("#status")).to_have_attribute("data-state", "success")
        expect(page.locator("#empty")).to_be_hidden()
        page.keyboard.press("Tab")
        expect(page.locator(".ds-skip")).to_be_focused()
        expect(page.locator("#jobs")).to_contain_text("USD 0.0143 (4/6 thành phần) · một phần")
        expect(page.locator("#jobs")).to_contain_text("thiếu search: 1")
        expect(page.locator("#jobs")).to_contain_text("usage 2/9 calls")
        page.locator("#jobs summary").click()
        expect(page.locator("#jobs")).to_contain_text("openai: USD 0.0143 · 4/6 thành phần")
        expect(page.locator("#jobs")).to_contain_text("thiếu token: 1")
        expect(page.locator("#jobs")).to_contain_text("sent / 2")
        expect(page.locator("#jobs")).to_contain_text("USD 2.0000 / 5.0000")
        expect(page.locator("#jobs")).to_contain_text("1/2 events")
        expect(page.locator("#jobs")).to_contain_text("Chưa có dữ liệu ngân sách")
        expect(page.locator("#jobs img")).to_have_count(0)
        page.locator("#filter").select_option("failed")
        expect(page.locator("#jobs tr")).to_have_count(1)
        expect(page.locator("#jobs")).to_contain_text("fixture-failed")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Page overflow"
        page.locator("#filter").select_option("queued")
        expect(page.locator("#empty")).to_be_visible()
        expect(page.locator("#jobs tr")).to_have_count(0)
        page.unroute("**/api/hc?op=monitor")
        page.route("**/api/hc?op=monitor", lambda route: route.fulfill(status=403, json={}))
        page.locator("#refresh").click()
        expect(page.locator("#status")).to_contain_text("Chỉ quản trị viên")
        expect(page.locator("#status")).to_have_attribute("data-state", "error")
        expect(page.locator("#alerts")).to_be_hidden()
        expect(page.locator("#sample")).to_be_hidden()
        expect(page.locator("#empty")).to_be_hidden()
        expect(page.locator("#jobs tr")).to_have_count(0)
        assert not errors, errors
        page.screenshot(path=f"/tmp/site_hc_operations_{width}.png")
        page.close()
    browser.close()
print("Operations desktop/mobile browser checks passed.")
