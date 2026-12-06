"""Public browser journey with the actual local background worker, all providers and email faked."""
import json, os, re, time, urllib.request
from playwright.sync_api import sync_playwright, expect

BASE="http://localhost:3101"
NOTIFY=re.search(r"Email/Telegram giả: (\S+)/last-email",open("/tmp/fake_background.log").read()).group(1)
EMAIL="hc-browser@example.invalid"

def last_email():
    with urllib.request.urlopen(NOTIFY+"/last-email",timeout=5) as response:
        return json.load(response)

def tick():
    # Local fixture only. Do not send this credential or requests to any live endpoint.
    request=urllib.request.Request(BASE+"/api/hc?op=tick",data=b"{}",headers={"Content-Type":"application/json","x-jobs-secret":"fixture-background-tick-0123456789"})
    with urllib.request.urlopen(request,timeout=5) as response:
        assert response.status==200

with sync_playwright() as p:
    browser=p.chromium.launch()
    context=browser.new_context(viewport={"width":390,"height":844})
    page=context.new_page()
    errors=[];dialogs=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    def dialog(d):
        dialogs.append(d.type);d.accept()
    page.on("dialog",dialog)
    page.goto(BASE+"/site/kiem-tra.html")
    expect(page.locator("#engines .chip")).to_have_count(3)
    expect(page.locator("#hcForm button[type=submit]")).to_be_enabled()
    page.fill('#hcForm [name=brand]','NetSpace')
    page.fill('#hcForm [name=website]','http://127.0.0.1:3198')
    page.fill('#hcForm [name=email]',EMAIL)
    page.check('#hcForm [name=consent]')
    page.click('#hcForm button[type=submit]')
    expect(page.locator("#stMail")).to_be_visible()
    verification=last_email()
    assert verification["to"]==[EMAIL]
    token=re.search(r"#v=([A-Za-z0-9_-]+)",verification["text"]).group(1)
    page.goto(BASE+"/site/kiem-tra.html#v="+token)
    expect(page.locator("#runInfo")).to_contain_text("Bạn có thể đóng trang"); expect(page.locator("#runInfo")).to_have_attribute("role", "status"); expect(page.locator("#runMsg")).to_have_text("")
    assert "#v=" not in page.url
    # Reload the same tab while queued, resume via session storage, no unload warning.
    page.reload()
    expect(page.locator("#runInfo")).to_contain_text("Bạn có thể đóng trang"); expect(page.locator("#runInfo")).to_have_attribute("role", "status"); expect(page.locator("#runMsg")).to_have_text("")
    assert page.evaluate("sessionStorage.getItem('bai_hc_verify')!==null")
    deadline=time.monotonic()+70
    while time.monotonic()<deadline and "/site/report.html?t=" not in page.url:
        tick();page.wait_for_timeout(1000)
    page.wait_for_url(re.compile(r".*/site/report\.html\?t=.*"),timeout=10000)
    expect(page.locator(".report-coverage")).to_contain_text("18/18")
    expect(page.locator("#pdf")).to_be_visible()
    assert page.evaluate("sessionStorage.getItem('bai_hc_verify')===null")
    assert not dialogs,dialogs
    deadline=time.monotonic()+15
    report_mail=None
    while time.monotonic()<deadline:
        tick()
        mail=last_email()
        if mail and mail["to"]==[EMAIL] and "/r/" in mail["text"]:
            report_mail=mail;break
        time.sleep(.3)
    assert report_mail,"report email not sent"
    assert re.search(r"/r/([A-Za-z0-9_-]+)",report_mail["text"]).group(1)==page.url.split("t=")[-1]
    assert page.request.get(BASE+"/api/hc?op=monitor").status==401
    admin=context.new_page()
    admin.goto(BASE+"/")
    admin.wait_for_selector('#login:not([hidden]),#app:not([hidden])')
    if admin.locator('#login').is_visible():
        admin.fill('#lgEmail','staff@netspace.vn');admin.fill('#lgPass','Mat-khau-1');admin.click('#lgBtn')
    expect(admin.locator('#app')).to_be_visible()
    admin.goto(BASE+"/hc-operations.html")
    expect(admin.locator('#status')).to_contain_text('Cập nhật')
    expect(admin.locator('#jobs tr')).to_have_count(1)
    expect(admin.locator('#jobs')).to_contain_text('sent / 1')
    expect(admin.locator('#sample')).to_contain_text('Mẫu job đã kết thúc: 1')
    assert not errors,errors
    browser.close()
print("PUBLIC_BACKGROUND_BROWSER_PASS: registration, fake email verification, reload/resume, background ticks, report, outbox and real admin route")
