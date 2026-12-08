"""Kiểm thử trình duyệt: landing brand.ai.vn (thiết kế hologram) và báo cáo Audit mẫu.
Chạy:  npm run dev:fake   rồi   python3 test/ui-landing.py"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright
BASE = os.environ.get("BASE", "http://localhost:3100")
ok = True
def check(name, cond, extra=""):
    global ok
    print(("  ✓ " if cond else "  ✗ ") + name + ((" – " + str(extra)[:240]) if extra and not cond else "")); ok = ok and bool(cond)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        ctx = await b.new_context(viewport={"width": 1440, "height": 900}); pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + "/site/home.html"); await pg.wait_for_timeout(1500)
        check("go to top is hidden on initial load", not await pg.locator('#back-to-top').is_visible())
        # Khung video nổi cạnh radar: không chồng nút nền tảng AI hay phần chữ; bấm mở popup YouTube, Esc/nút đóng/vùng tối đều đóng và dừng video
        vg = await pg.evaluate("""()=>{const R=e=>e.getBoundingClientRect(),c=R(document.querySelector('#vidOpen')),ov=(a,b)=>!(a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1);
          return {nodes:[...document.querySelectorAll('.radar-node,.radar-degree')].some(n=>ov(c,R(n))),text:ov(c,R(document.querySelector('.hero-grid>div'))),inHolo:!!document.querySelector('#holo #vidOpen')}}""")
        check("khung video nằm trong radar, không chồng nút AI, nhãn độ hay phần chữ", vg['inHolo'] and not vg['nodes'] and not vg['text'], vg)
        check("chưa bấm thì chưa tải YouTube", await pg.locator('iframe[src*="youtube"]').count() == 0)
        await pg.click('#vidOpen', force=True); await pg.wait_for_selector('#vidDlg[open] iframe')
        src = await pg.get_attribute('#vidFrame iframe', 'src')
        check("bấm khung: popup mở, phát video 3mWc29NqxW0 từ youtube-nocookie, khóa cuộn trang", src.startswith('https://www.youtube-nocookie.com/embed/3mWc29NqxW0?autoplay=1') and await pg.evaluate("document.documentElement.classList.contains('vid-lock')"), src)
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(150)
        check("Esc đóng popup, gỡ video, trả lại tiêu điểm cho khung", not await pg.evaluate("document.querySelector('#vidDlg').open") and await pg.locator('#vidFrame iframe').count() == 0 and await pg.evaluate("document.activeElement.id") == 'vidOpen' and not await pg.evaluate("document.documentElement.classList.contains('vid-lock')"))
        await pg.click('#vidOpen', force=True); await pg.wait_for_selector('#vidDlg[open]'); await pg.click('#vidClose'); await pg.wait_for_timeout(150)
        closed_btn = not await pg.evaluate("document.querySelector('#vidDlg').open")
        await pg.click('#vidOpen', force=True); await pg.wait_for_selector('#vidDlg[open]'); await pg.mouse.click(8, 8); await pg.wait_for_timeout(150)
        check("nút đóng và bấm vùng tối bên ngoài đều đóng popup", closed_btn and not await pg.evaluate("document.querySelector('#vidDlg').open") and await pg.locator('#vidFrame iframe').count() == 0)
        csp = [h for r in json.load(open('vercel.json'))['headers'] for h in r['headers'] if h['key'] == 'Content-Security-Policy' and any(x.get('value') == 'brand.ai.vn' for x in r.get('has', []))]
        check("CSP của brand.ai.vn cho phép nhúng youtube-nocookie", csp and 'https://www.youtube-nocookie.com' in csp[0]['value'].split('frame-src')[1].split(';')[0], csp)
        check("removed statistics are absent, customer journey retained", await pg.locator('#vi-sao .stats,#vi-sao [data-count]').count()==0 and await pg.locator('#vi-sao + .section .journey .step').count()==4)
        check("passive chat contains question, three example results and disclaimer", await pg.locator('#aichat .ac-question').is_visible() and await pg.locator('#aichat .ac-results li').count()==3 and await pg.locator('#aichat .ac-caption').is_visible())
        check("passive chat has no interactive descendants", await pg.locator('#aichat a,#aichat button,#aichat input,#aichat textarea,#aichat select,#aichat [tabindex],#aichat [contenteditable],#aichat [role=button]').count()==0)
        await pg.locator('#aichat').scroll_into_view_if_needed()
        await pg.wait_for_function("document.querySelector('#aichat').dataset.motion==='running'")
        before=await pg.locator('#aichat').bounding_box()
        await pg.wait_for_timeout(1800)
        after=await pg.locator('#aichat').bounding_box()
        check("animation preserves all visible content and card geometry", await pg.locator('#aichat .ac-question').is_visible() and await pg.locator('#aichat .ac-absence').is_visible() and abs(before['height']-after['height'])<1)
        check("assistant uses staged motion effects", await pg.locator('#aichat').evaluate("""e=>getComputedStyle(e.querySelector('.ac-orb')).animationName==='ac-demo-breath' && getComputedStyle(e.querySelector('.ac-bubble'),'::after').animationName==='ac-demo-sweep' && getComputedStyle(e.querySelector('.ac-results li')).animationName==='ac-demo-line'"""))
        await pg.evaluate("window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})")
        await pg.wait_for_function("document.querySelector('#aichat').dataset.motion==='paused'")
        check("animation removed when offscreen", await pg.locator('#aichat .ac-orb').evaluate("e=>getComputedStyle(e).animationName==='none'"))
        await pg.evaluate("window.scrollTo({top:0,behavior:'instant'})")
        for theme in ("dark","light"):
            for w in (390,820,1440):
                demo=await b.new_page(viewport={"width":w,"height":844},color_scheme=theme)
                await demo.route("**/site/home.js*",lambda route: route.abort())
                await demo.goto(BASE+"/site/home.html")
                check(f"no JS {theme} {w}: complete passive illustration visible",await demo.locator('#aichat .ac-question').is_visible() and await demo.locator('#aichat .ac-results li').count()==3 and await demo.locator('#aichat .ac-absence').is_visible() and await demo.locator('#aichat a,#aichat button,#aichat input').count()==0)
                check(f"no JS {theme} {w}: removed metrics absent and journey intact",await demo.locator('#vi-sao .stats,#vi-sao [data-count]').count()==0 and await demo.locator('#vi-sao + .section .journey .step').count()==4)
                tower = await demo.locator('.tower-art svg').evaluate("""svg => {
                    const svgRect=svg.getBoundingClientRect(), names=['Tìm thấy','Nhận diện','Hiểu đúng','Kiểm chứng','Thẩm quyền','Được đề xuất'];
                    const layers=[...svg.querySelectorAll('g.pl')];
                    return {count:layers.length, labels:layers.every((g,i)=>{
                        const label=g.querySelector('text'), line=g.querySelector('path.lead'), dot=g.querySelector('circle'), r=label.getBoundingClientRect();
                        return label.textContent.trim()==='L'+(i+1)+' '+names[i] &&
                            [label,line,dot].every(el=>el && getComputedStyle(el).display!=='none' && getComputedStyle(el).visibility==='visible') &&
                            r.width>0 && r.left>=svgRect.left-1 && r.right<=svgRect.right+2 &&
                            r.top>=svgRect.top-1 && r.bottom<=svgRect.bottom+1 &&
                            Math.abs(Number(label.getAttribute('y'))-Number(dot.getAttribute('cy'))-5)<.01;
                    })};
                }""")
                check(f"no JS {theme} {w}: all six SVG tower labels and connectors visible and aligned", tower['count']==6 and tower['labels'],tower)
                check(f"no JS {theme} {w}: no horizontal overflow",not await demo.evaluate("document.documentElement.scrollWidth>innerWidth+1"))
                await demo.close()
        for theme in ("dark","light"):
            narrow=await b.new_page(viewport={"width":320,"height":640},color_scheme=theme,reduced_motion="reduce")
            await narrow.goto(BASE+"/site/home.html")
            labels=await narrow.locator('.tower-art svg').evaluate("""svg=>{
                const r=svg.getBoundingClientRect();
                return [...svg.querySelectorAll('.pl text')].map(el=>{
                    const b=el.getBoundingClientRect();
                    return {visible:b.width>0&&getComputedStyle(el).display!=='none',inside:b.right<=r.right+2&&b.left>=r.left-1,size:parseFloat(getComputedStyle(el).fontSize)*svg.getScreenCTM().a};
                });
            }""")
            check(f"320px {theme}: all six labels fit the artwork", len(labels)==6 and all(x['visible'] and x['inside'] and x['size']>=10 for x in labels),labels)
            await narrow.close()
        share = await pg.evaluate("""(async()=>{const m=n=>document.querySelector('meta[property="'+n+'"],meta[name="'+n+'"]')?.content;const src=m('og:image');const i=new Image();i.src=src.replace('https://brand.ai.vn','');await i.decode().catch(()=>{});return {src,w:i.naturalWidth,h:i.naturalHeight,card:m('twitter:card'),alt:m('og:image:alt'),locale:m('og:locale')}})()""")
        check("ảnh chia sẻ landing 1200×630, có alt, thẻ lớn và vi_VN", share['src'].endswith('/site/assets/og-home.jpg') and share['w'] == 1200 and share['h'] == 630 and share['card'] == 'summary_large_image' and share['alt'] and share['locale'] == 'vi_VN', share)
        check("trang chủ không bị chặn lập chỉ mục", not await pg.evaluate("!!document.querySelector('meta[name=robots]')"))
        check("tiêu đề giữ nguyên văn cho bot AI; 'hỏi AI,' đi liền nhau", await pg.evaluate("document.querySelector('h1').textContent.replace(/\\s+/g,' ').trim()==='Khi khách hàng hỏi AI, thương hiệu của bạn có được nhắc tên?'&&document.querySelector('.ask-wrap').getClientRects().length===1"))
        check("ít nhất 4 liên kết tới /kiem-tra", await pg.evaluate("document.querySelectorAll('a[href=\"/kiem-tra\"]').length") >= 4)
        check("radar và 6 logo AI tải đủ", await pg.evaluate("[...document.querySelectorAll('.radar-node img')].every(i=>i.complete&&i.naturalWidth>0)&&document.querySelectorAll('.radar-node img').length===6&&document.querySelector('.radar-brand').textContent==='Brand'&&document.querySelectorAll('.radar-degree').length===8&&!document.querySelector('.radar-tally')"))
        # Radar quay vòng 5,4 giây và xóa kết quả đầu mỗi vòng; chờ tới lúc có kết quả thay vì chờ cố định 8 giây
        # (chờ cố định đôi khi rơi đúng khoảng 0,75 giây đầu vòng, khi chưa chip nào có kết quả).
        await pg.wait_for_function("document.querySelectorAll('.hero .engines span.hit,.hero .engines span.miss').length>0", timeout=12000)
        check("hàng tên AI luôn một dòng khi có kết quả", await pg.evaluate("new Set([...document.querySelectorAll('.hero .engines span')].map(x=>Math.round(x.getBoundingClientRect().top))).size===1 && document.querySelectorAll('.hero .engines span.hit,.hero .engines span.miss').length>0"))
        samples = await pg.evaluate("[...document.querySelectorAll('a[href=\"/bao-cao-audit-mau\"]')].map(a=>a.target)")
        check("cả 4 nút báo cáo mẫu (đầu trang, dưới lịch 10 ngày, dưới \"Doanh nghiệp nhận được\", gói AI Brand Audit) mở /bao-cao-audit-mau ở tab mới", len(samples) == 4 and all(t == '_blank' for t in samples), samples)
        await pg.evaluate("document.documentElement.style.scrollBehavior='auto'")
        await pg.locator('[data-package="AI Brand Care"]').scroll_into_view_if_needed(); await pg.click('[data-package="AI Brand Care"]'); await pg.wait_for_timeout(900)
        check("'Nhận báo giá' chọn sẵn đúng gói và đặt con trỏ vào Họ tên", await pg.evaluate("document.querySelector('#leadForm [name=package]').value==='AI Brand Care'&&document.activeElement.name==='name'"))
        check("không còn tên gói cũ 'Intelligence'", "Intelligence" not in await pg.content())
        r = await pg.goto(BASE + "/site/bao-cao-audit-mau.html"); await pg.wait_for_timeout(800)
        check("báo cáo mẫu có thẻ noindex", await pg.evaluate("(document.querySelector('meta[name=robots]')||{}).content||''") == "noindex, nofollow")
        html = await pg.content()
        check("báo cáo mẫu không gọi Tailwind CDN, dùng CSS cố định", "cdn.tailwindcss.com" not in html and await pg.evaluate("[...document.styleSheets].some(s=>(s.href||'').split('?')[0].endsWith('/site/bao-cao-audit-mau.css'))"))
        check("báo cáo mẫu được định dạng (phông và màu theo cấu hình riêng)", await pg.evaluate("getComputedStyle(document.body).fontFamily.startsWith('Inter')"))
        for w in (390, 820):
            m = await b.new_page(viewport={"width": w, "height": 844}); await m.goto(BASE + "/site/home.html"); await m.wait_for_timeout(800)
            check(f"landing {w}px không tràn ngang", not await m.evaluate("document.documentElement.scrollWidth>innerWidth+1"))
            await m.evaluate("window.scrollTo({top:document.body.scrollHeight,behavior:'instant'})")
            await m.wait_for_function("!document.querySelector('#back-to-top').hidden")
            await m.click('#back-to-top')
            await m.wait_for_function("scrollY <= 1 && document.querySelector('#back-to-top').hidden")
            check(f"landing {w}px: smooth go to top works",True)
            await m.close()
        for w in (1025, 1280, 1366, 1440, 1920, 2560, 3440, 3840):
            d = await b.new_page(viewport={"width": w, "height": 900}, reduced_motion="reduce")
            d.on('pageerror', lambda e: errs.append(str(e)))
            await d.goto(BASE + "/site/home.html")
            if w == 1440:
                check("reduced motion chat remains fully visible and static", await d.locator('#aichat .ac-bubble').is_visible() and await d.locator('#aichat .ac-results li').count()==3 and await d.locator('#aichat').get_attribute('data-motion')=='paused')
                check("reduced motion disables visual effects", await d.locator('#aichat').evaluate("""e=>getComputedStyle(e.querySelector('.ac-orb')).animationName==='none' && getComputedStyle(e.querySelector('.ac-bubble'),'::after').animationName==='none'"""))
                await d.evaluate("window.scrollTo({top:document.body.scrollHeight,behavior:'instant'})")
                await d.wait_for_function("!document.querySelector('#back-to-top').hidden")
                await d.click('#back-to-top')
                await d.wait_for_function("scrollY <= 1 && document.querySelector('#back-to-top').hidden")
                check("reduced motion go to top works", True)
                item = d.locator('.tower li[data-l]').first
                await item.focus()
                check("tower keyboard focus highlights matching layer", await item.evaluate("(e) => e.classList.contains('hl')"))
                await item.press('Enter')
                check("tower Enter keeps layer highlighted", await item.evaluate("(e) => e.classList.contains('hl')"))
            metrics = await d.evaluate("""() => ({wrap:document.querySelector('.hero-grid').getBoundingClientRect().width, width:document.documentElement.clientWidth, scroll:document.documentElement.scrollWidth, nav:document.querySelector('.nav-in').scrollWidth})""")
            check(f"desktop {w}px: fluid wrapper capped at 1440px", abs(metrics['wrap'] - min(metrics['width'], 1440)) <= 2, metrics)
            check(f"desktop {w}px: no horizontal overflow", metrics['scroll'] <= metrics['width'] + 1 and metrics['nav'] <= metrics['width'] + 1, metrics)
            panel = await d.evaluate("""() => {const p=document.querySelector('#vi-sao .visibility-panel'), r=p.getBoundingClientRect(), chat=p.querySelector('.aichat').getBoundingClientRect(), copy=p.querySelector('.visibility-copy').getBoundingClientRect(), next=document.querySelector('#vi-sao + .section'), journey=next.querySelector('.journey'); return {features:p.querySelectorAll('.visibility-features li').length, stats:p.querySelectorAll('.stats,.stat,.visibility-metrics,[data-count]').length, chatInside:chat.left>=r.left-1&&chat.right<=r.right+1, aligned:Math.abs(chat.top-copy.top)<2, journey:journey.querySelectorAll('.step').length, gap:next.getBoundingClientRect().top-r.bottom}}""")
            check(f"desktop {w}px: visibility illustration directly precedes journey without metrics", panel['features']==3 and panel['stats']==0 and panel['chatInside'] and panel['aligned'] and panel['journey']==4 and 0 <= panel['gap'] <= 72, panel)
            await d.close()
        check("không có lỗi JavaScript", not errs, errs)
        await b.close()
    print("\nTẤT CẢ ĐẠT" if ok else "\nCÓ LỖI"); sys.exit(0 if ok else 1)
asyncio.run(main())
