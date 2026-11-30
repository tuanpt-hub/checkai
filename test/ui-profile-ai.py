"""Kiểm thử trình duyệt: Hồ sơ thương hiệu – AI đọc website / tệp hồ sơ (Word, PowerPoint, PDF, TXT) và gợi ý; duyệt Dùng / Bỏ qua.
Chạy:  npm run dev:fake   rồi   python3 test/ui-profile-ai.py"""
import asyncio, os, sys, zipfile, threading, http.server, socketserver
from playwright.async_api import async_playwright
BASE = os.environ.get("BASE", "http://localhost:3100"); D = "/tmp/pf-test"; os.makedirs(D, exist_ok=True)
ok = True
def check(name, cond, extra=""):
    global ok
    print(("  ✓ " if cond else "  ✗ ") + name + ((" – " + str(extra)[:260]) if extra and not cond else "")); ok = ok and bool(cond)
# ---- Tệp thử thật
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
with zipfile.ZipFile(f"{D}/hoso.docx", "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
    z.writestr("word/document.xml", f'<?xml version="1.0" encoding="UTF-8"?><w:document {W}><w:body>' + "".join(f"<w:p><w:r><w:t>{t}</w:t></w:r></w:p>" for t in [
        "Hồ sơ năng lực NetSpace", "Công ty Cổ phần Công nghệ &amp; Truyền thông Không Gian Số", "Thành lập năm 2015 tại Hà Nội, phục vụ thị trường Việt Nam.",
        "Dịch vụ: Quản lý KOL, sản xuất nội dung, mạng lưới kênh.", "Ban lãnh đạo: Ông A – Tổng Giám đốc", "Văn phòng: Tầng 3, Mipec, 229 Tây Sơn"]) + "</w:body></w:document>")
A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
with zipfile.ZipFile(f"{D}/gioithieu.pptx", "w", zipfile.ZIP_DEFLATED) as z:
    for i, t in enumerate(["NetSpace – Hệ sinh thái truyền thông số", "Quản lý KOL và sản xuất nội dung cho doanh nghiệp tại Việt Nam, thành lập năm 2015"], 1):
        z.writestr(f"ppt/slides/slide{i}.xml", f'<?xml version="1.0"?><p:sld {A}><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>{t}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
def pdf(path, lines):
    stream = "BT /F1 12 Tf 50 750 Td 16 TL " + " ".join(f"({l}) Tj T*" for l in lines) + " ET" if lines else ""
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out = "%PDF-1.4\n"; offs = []
    for i, o in enumerate(objs, 1): offs.append(len(out)); out += f"{i} 0 obj\n{o}\nendobj\n"
    x = len(out); out += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offs) + f"trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n"
    open(path, "w", encoding="latin-1").write(out)
pdf(f"{D}/profile.pdf", ["NetSpace company profile.", "Founded 2015 in Hanoi, Viet Nam.", "Services: KOL management, content production, channel network.", "We serve brands and enterprises that need digital communication."] * 3)
pdf(f"{D}/scan.pdf", [])
open(f"{D}/ghichu.txt", "w", encoding="utf-8").write("NetSpace – ghi chú thương hiệu. Thành lập năm 2015. " * 5)
# ---- Website giả
PAGES = {"/": '<html><head><title>NetSpace</title><script type="application/ld+json">{"@type":"Organization","name":"NetSpace","legalName":"Công ty Cổ phần Công nghệ & Truyền thông Không Gian Số"}</script></head><body><a href="/gioi-thieu">Giới thiệu</a><h1>NetSpace</h1><p>Hệ sinh thái truyền thông số tại Việt Nam.</p></body></html>',
         "/gioi-thieu": "<html><body><p>Thành lập năm 2015 tại Hà Nội.</p></body></html>"}
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        b = PAGES.get(self.path); self.send_response(200 if b else 404); self.send_header("content-type", "text/html; charset=utf-8"); self.end_headers(); self.wfile.write((b or "nf").encode())
    def log_message(self, *a): pass
srv = socketserver.TCPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); SITE = f"http://127.0.0.1:{srv.server_address[1]}/"
async def run_ai(pg):
    n = await pg.evaluate("(jobsByAudit[cur]||[]).filter(j=>j.kind==='gen:profile'&&j.appliedAt).length")
    await pg.click('[data-act="pfAI"]')
    await pg.wait_for_function(f"(jobsByAudit[cur]||[]).filter(j=>j.kind==='gen:profile'&&j.appliedAt).length>{n} && !applying.size", timeout=60000); await pg.wait_for_timeout(300)
async def setw(pg, v):
    await pg.fill('#f_website', v); await pg.evaluate("document.activeElement.blur()"); await pg.wait_for_timeout(200)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        pg = await b.new_page(viewport={"width": 1300, "height": 900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + "/"); await pg.wait_for_selector('#login:not([hidden]),#app:not([hidden])')
        if await pg.evaluate("!document.querySelector('#login').hidden"):
            await pg.fill('#lgEmail', 'staff@netspace.vn'); await pg.fill('#lgPass', 'Mat-khau-1'); await pg.click('#lgBtn')
        await pg.wait_for_selector('#app:not([hidden])'); await pg.click('#newAudit'); await pg.wait_for_timeout(200); await pg.click('[data-act="seed"]')
        await pg.wait_for_function("document.querySelector('#saveState').textContent==='Đã lưu'", timeout=15000)
        await pg.evaluate("Object.assign(A().profile,{legal:'',leaders:'',claims:'',website:''});touch();tab='profile';renderAll()"); await pg.wait_for_timeout(300)
        check("vùng 'Nguồn để AI gợi ý' ở đầu trang, ghi rõ không bắt buộc; ô website chỉ còn ở vùng này", await pg.evaluate("(()=>{const p=document.querySelector('.pf-ai');return !!p&&p===document.querySelector('.profile-section>.panel')&&p.innerText.includes('Không bắt buộc')&&document.querySelectorAll('#f_website').length===1&&!!p.querySelector('#f_website')})()"))
        check("chưa có website và tệp: nút AI đọc và gợi ý bị khóa", await pg.is_disabled('[data-act="pfAI"]'))
        print("Tệp Word")
        await pg.set_input_files('#pfFile', f"{D}/hoso.docx"); await pg.wait_for_function("pfFile&&!pfFile.reading", timeout=15000)
        check("đọc tệp Word ngay trên trình duyệt", "Word" in await pg.inner_text('.pf-drop') and await pg.evaluate("pfFile.text.includes('Tổng Giám đốc')"))
        before = await pg.evaluate("JSON.stringify(A().profile)")
        await run_ai(pg)
        check("có danh sách gợi ý chờ duyệt, ghi nguồn 'tệp hồ sơ'", await pg.evaluate("document.querySelectorAll('.pf-row').length>=4") and "tệp hồ sơ" in await pg.inner_text('.pf-sug'))
        check("chưa bấm Dùng thì hồ sơ không bị ghi đè", await pg.evaluate("JSON.stringify(A().profile)") == before)
        await pg.click('[data-act="pfSkip"][data-k="market"]') if await pg.query_selector('[data-act="pfSkip"][data-k="market"]') else None
        check("Bỏ qua: gợi ý biến mất, ô giữ nguyên", not await pg.query_selector('[data-k="market"]'))
        await pg.click('[data-act="pfFillEmpty"]'); await pg.wait_for_timeout(300)
        check("Điền các ô đang trống: điền tên pháp lý, lãnh đạo, tuyên bố", await pg.evaluate("A().profile.legal.includes('Không Gian Số')&&A().profile.leaders.includes('Tổng Giám đốc')&&A().profile.claims.includes('2015')"))
        await pg.wait_for_function("document.querySelector('#saveState').textContent==='Đã lưu'", timeout=15000)
        srv_ok = await pg.evaluate("api('/api/audits/'+cur).then(r=>r.audit.profile.leaders.includes('Tổng Giám đốc'))")
        check("giá trị đã dùng được lưu lên máy chủ", srv_ok)
        print("PDF, PowerPoint, TXT")
        await pg.set_input_files('#pfFile', f"{D}/profile.pdf"); await pg.wait_for_function("pfFile&&!pfFile.reading", timeout=30000)
        check("đọc PDF bằng pdf.js (cùng nguồn, tải khi cần)", "PDF" in await pg.inner_text('.pf-drop') and "1 trang" in await pg.inner_text('.pf-drop') and await pg.evaluate("pfFile.text.includes('Founded 2015')"), await pg.inner_text('.pf-drop'))
        await run_ai(pg)
        check("AI gợi ý từ PDF", await pg.evaluate("!!(A().profileSuggest.fields.audience)"))
        await pg.set_input_files('#pfFile', f"{D}/gioithieu.pptx"); await pg.wait_for_function("pfFile&&!pfFile.reading", timeout=15000)
        check("đọc PowerPoint theo từng trang chiếu", "PowerPoint" in await pg.inner_text('.pf-drop') and "2 trang" in await pg.inner_text('.pf-drop'))
        await pg.set_input_files('#pfFile', f"{D}/ghichu.txt"); await pg.wait_for_function("pfFile&&!pfFile.reading", timeout=15000)
        check("đọc tệp TXT", "Văn bản" in await pg.inner_text('.pf-drop'))
        await pg.set_input_files('#pfFile', f"{D}/scan.pdf"); await pg.wait_for_function("pfFile&&!pfFile.reading", timeout=30000)
        check("PDF không có chữ (bản scan): báo rõ, không gửi cho AI", "không có chữ" in await pg.inner_text('.pf-drop') and await pg.is_disabled('[data-act="pfAI"]'))
        await pg.click('[data-act="pfFileClear"]'); await pg.wait_for_timeout(200)
        print("Chỉ website")
        await setw(pg, SITE)
        await pg.evaluate("Object.assign(A().profile,{legal:''});touch();renderAll()"); await pg.wait_for_timeout(200)
        await run_ai(pg)
        src = await pg.evaluate("(A().profileSuggest.fields.legal||{}).source")
        check("chỉ website: đọc website, gợi ý tên pháp lý, nguồn 'website'", src == "website" and await pg.evaluate("A().profileSuggest.website.length>0"), src)
        await pg.click('[data-act="pfUse"][data-k="legal"]'); await pg.wait_for_timeout(200)
        check("Dùng: điền vào ô, gợi ý biến mất", await pg.evaluate("A().profile.legal.includes('Không Gian Số')") and not await pg.query_selector('[data-act="pfUse"][data-k="legal"]'))
        await pg.click('[data-act="pfClear"]') if await pg.query_selector('[data-act="pfClear"]') else None
        m = await b.new_page(viewport={"width": 390, "height": 844}); await m.goto(BASE + "/"); await m.wait_for_selector('#app:not([hidden]),#login:not([hidden])')
        if await m.evaluate("!document.querySelector('#login').hidden"):
            await m.fill('#lgEmail', 'staff@netspace.vn'); await m.fill('#lgPass', 'Mat-khau-1'); await m.click('#lgBtn')
        await m.wait_for_selector('#app:not([hidden])'); await m.evaluate("tab='profile';renderAll()"); await m.wait_for_timeout(400)
        check("điện thoại: không tràn ngang", not await m.evaluate("document.documentElement.scrollWidth>document.documentElement.clientWidth+1"))
        await pg.screenshot(path="/tmp/pf_d.png", full_page=False); await m.screenshot(path="/tmp/pf_m.png", full_page=True)
        check("không có lỗi JavaScript", not errs, errs)
        await b.close()
    srv.shutdown(); print("\nTẤT CẢ ĐẠT" if ok else "\nCÓ LỖI"); sys.exit(0 if ok else 1)
asyncio.run(main())
