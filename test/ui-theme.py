"""Kiểm thử trình duyệt: giao diện sáng/tối trên 3 trang công khai (landing, /kiem-tra, trang kết quả mẫu tĩnh).
Chạy:  npm run dev:fake   rồi   python3 test/ui-theme.py"""
import asyncio, os, sys
from playwright.async_api import async_playwright
BASE = os.environ.get("BASE", "http://localhost:3100")
PAGES = ["/site/home.html", "/site/kiem-tra.html", "/site/report.html"]
ok = True
def check(name, cond, extra=""):
    global ok
    print(("  ✓ " if cond else "  ✗ ") + name + ((" – " + str(extra)[:240]) if extra and not cond else "")); ok = ok and bool(cond)

STATE = """() => { const r = document.documentElement, b = document.querySelector('[data-theme-toggle]');
  const vis = s => [...document.querySelectorAll(s)].filter(e => e.offsetParent !== null && getComputedStyle(e).display !== 'none').length;
  return { theme: r.dataset.theme, meta: (document.querySelector('meta[name="theme-color"]') || {}).content,
    label: b && b.getAttribute('aria-label'), logoW: vis('header .logo-w'), footBg: (()=>{const f=document.querySelector('footer');return f?getComputedStyle(f).backgroundColor:''})(), headBg: getComputedStyle(document.querySelector('header')).backgroundColor,
    bg: (()=>{const b=getComputedStyle(document.body).backgroundColor;return /rgba\(0, 0, 0, 0\)|transparent/.test(b)?getComputedStyle(document.documentElement).backgroundColor:b})(), overflow: document.documentElement.scrollWidth > innerWidth + 1 }; }"""

def lum(rgb):
    import re
    v = [int(x) / 255 for x in re.findall(r"\d+", rgb)[:3]]
    v = [c / 12.92 if c <= .03928 else ((c + .055) / 1.055) ** 2.4 for c in v]
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]

def dark(css):
    """Nền header/footer phải tối (độ sáng tương đối < 0,05) kể cả ở giao diện sáng."""
    return bool(css) and 'rgba(0, 0, 0, 0)' not in css and lum(css) < 0.05

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        print("Mặc định theo cài đặt máy")
        for scheme in ("dark", "light"):
            ctx = await b.new_context(viewport={"width": 1440, "height": 900}, color_scheme=scheme)
            for path in PAGES:
                pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.goto(BASE + path); await pg.wait_for_selector('[data-theme-toggle]')
                s = await pg.evaluate(STATE)
                check(f"{path} máy để {scheme}: trang mở giao diện {scheme}, logo trắng, màu thanh trình duyệt khớp, header/footer luôn tối",
                      s['theme'] == scheme and s['meta'] == ('#F4F7FC' if scheme == 'light' else '#02040C') and s['logoW'] == 1 and (scheme == 'dark' or (dark(s['headBg']) and dark(s['footBg']))), s)
                await pg.close()
            await ctx.close()

        print("Bấm nút: đổi giao diện, nhớ lựa chọn khi tải lại và sang trang khác")
        ctx = await b.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + PAGES[0]); await pg.wait_for_selector('[data-theme-toggle]')
        check("nút có nhãn cho trình đọc màn hình", (await pg.evaluate(STATE))['label'] == "Chuyển sang giao diện sáng")
        await pg.click('[data-theme-toggle]'); await pg.wait_for_timeout(1200)
        s = await pg.evaluate(STATE)
        check("bấm nút → giao diện sáng, nền sáng, nhãn nút đổi", s['theme'] == 'light' and lum(s['bg']) > .8 and s['label'] == "Chuyển sang giao diện tối", s)
        await pg.reload(); await pg.wait_for_selector('[data-theme-toggle]')
        check("tải lại trang vẫn giữ giao diện sáng dù máy để chế độ tối", (await pg.evaluate(STATE))['theme'] == 'light')
        await pg.goto(BASE + PAGES[1]); await pg.wait_for_selector('[data-theme-toggle]')
        check("sang /kiem-tra vẫn giữ giao diện sáng", (await pg.evaluate(STATE))['theme'] == 'light')
        await pg.keyboard.press('Tab')
        await pg.focus('[data-theme-toggle]'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(600)
        check("dùng bàn phím (Enter) chuyển lại giao diện tối", (await pg.evaluate(STATE))['theme'] == 'dark')
        await ctx.close()

        print("Độ tương phản chữ và bố cục ở giao diện sáng")
        for w in (390, 820, 1440):
            ctx = await b.new_context(viewport={"width": w, "height": 900}, color_scheme="light")
            for path in PAGES:
                pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.goto(BASE + path); await pg.wait_for_selector('[data-theme-toggle]'); await pg.wait_for_timeout(300)
                r = await pg.evaluate("""() => { const t = document.querySelector('[data-theme-toggle]').getBoundingClientRect();
                  const lead = document.querySelector('.lead, .k-lead, p'); const h = document.querySelector('h1');
                  return { overflow: document.documentElement.scrollWidth > innerWidth + 1, toggle: t.width > 0 && t.right <= innerWidth,
                    lead: lead ? getComputedStyle(lead).color : null, h1: h ? getComputedStyle(h).color : null, bg: (()=>{const b=getComputedStyle(document.body).backgroundColor;return /rgba\(0, 0, 0, 0\)|transparent/.test(b)?getComputedStyle(document.documentElement).backgroundColor:b})() }; }""")
                cr = lambda fg: (max(lum(fg), lum(r['bg'])) + .05) / (min(lum(fg), lum(r['bg'])) + .05) if fg else 21
                check(f"{path} {w}px sáng: không tràn ngang, nút hiện trong màn hình, chữ đạt tương phản ≥ 4,5:1",
                      not r['overflow'] and r['toggle'] and cr(r['lead']) >= 4.5 and cr(r['h1']) >= 4.5, {**r, 'cr_lead': round(cr(r['lead']), 1)})
                await pg.close()
            await ctx.close()

        print("Header điện thoại: nút giao diện không che dòng chữ cạnh logo")
        for w in (360, 375, 390, 412):
            pg = await b.new_page(viewport={"width": w, "height": 800}, color_scheme="light")
            await pg.goto(BASE + PAGES[0]); await pg.wait_for_selector('[data-theme-toggle]')
            gap = await pg.evaluate("""() => { const tg = document.querySelector('.tagline'), t = document.querySelector('[data-theme-toggle]').getBoundingClientRect();
              return getComputedStyle(tg).display === 'none' ? 99 : Math.round(t.left - tg.getBoundingClientRect().right); }""")
            check(f"landing {w}px: khoảng cách dòng chữ – nút ≥ 4px", gap >= 4, gap); await pg.close()

        print("Bản in giữ nền trắng ở cả hai giao diện")
        for scheme in ("dark", "light"):
            pg = await b.new_page(color_scheme=scheme); await pg.goto(BASE + PAGES[2]); await pg.emulate_media(media="print")
            check(f"trang kết quả in ({scheme}): nền trắng, ẩn nút giao diện",
                  await pg.evaluate("getComputedStyle(document.body).backgroundColor==='rgb(255, 255, 255)' && getComputedStyle(document.querySelector('[data-theme-toggle]')).display==='none'"))
            await pg.close()
        check("không có lỗi JavaScript", not errs, errs)
        await b.close()
    print("\nTẤT CẢ ĐẠT" if ok else "\nCÓ LỖI"); sys.exit(0 if ok else 1)
asyncio.run(main())
