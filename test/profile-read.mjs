import assert from 'node:assert/strict';
import http from 'node:http';
import { startFakes, USERS } from './fakes.js';
import { startServer } from '../scripts/dev.js';
import { htmlText, pageLinks, orgFacts } from '../api/_lib/scan.js';
const of = orgFacts('<script type="application/ld+json">{"@graph":[{"@type":"WebSite","name":"x"},{"@type":["Organization"],"name":"NS","founder":{"@type":"Person","name":"Ông A"},"address":{"streetAddress":"229 Tây Sơn","addressLocality":"Hà Nội"},"sameAs":["https://fb.com/ns"]}]}</script><script type="application/ld+json">{lỗi</script>');

// Đọc website để AI gợi ý hồ sơ: chọn đúng trang quan trọng, bỏ liên kết ngoài, lấy chữ và dữ liệu tổ chức.
assert.deepEqual(of, [{ name: 'NS', founder: 'Ông A', address: '229 Tây Sơn, Hà Nội', sameAs: ['https://fb.com/ns'] }], 'đọc @graph, người, địa chỉ; bỏ qua JSON-LD lỗi');
assert.equal(htmlText('<p>A</p><script>x()</script><style>.a{}</style><div>B &amp; C</div>'), 'A\nB & C');
assert.deepEqual(pageLinks('<a href="/a">A</a><a href="https://khac.vn/b">B</a><a href="#x">C</a>', 'https://ns.vn/').map((l) => l.url), ['https://ns.vn/a']);
const PAGES = {
  '/': `<html><head><title>NetSpace</title><meta name="description" content="Truyền thông số"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"NetSpace","legalName":"Công ty Cổ phần Công nghệ & Truyền thông Không Gian Số"}</script></head><body><a href="/gioi-thieu">Giới thiệu</a><a href="/dich-vu">Dịch vụ</a><a href="/ban-lanh-dao">Đội ngũ</a><a href="/lien-he">Liên hệ</a><a href="https://ngoai.vn/x">Ngoài</a><h1>NetSpace</h1><p>Hệ sinh thái truyền thông số tại Việt Nam.</p></body></html>`,
  '/gioi-thieu': '<html><body><p>Thành lập năm 2015 tại Hà Nội.</p></body></html>', '/dich-vu': '<html><body><li>Quản lý KOL</li></body></html>',
  '/ban-lanh-dao': '<html><body><p>Ông A – Tổng Giám đốc</p></body></html>', '/lien-he': '<html><body><p>229 Tây Sơn</p></body></html>' };
const site = http.createServer((req, res) => { const h = PAGES[req.url]; res.writeHead(h ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); res.end(h || 'không có'); }).listen(0);
const f = await startFakes();
Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${f.ports.supabase}`, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', SUPABASE_SECRET_KEY: 'sb_secret_test', ALLOWED_EMAIL_DOMAINS: 'netspace.vn', COOKIE_INSECURE: '1', SCAN_ALLOW_PRIVATE: '1', DAILY_CALL_LIMIT: '100' });
delete process.env.VERCEL;
const server = await startServer(0), base = `http://127.0.0.1:${server.address().port}`, url = `http://127.0.0.1:${site.address().port}/`;
const post = (cookie, body) => fetch(base + '/api/scan?op=read', { method: 'POST', headers: { 'content-type': 'application/json', 'X-ABR': '1', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
try {
  assert.equal((await post(null, { url })).status, 401, 'cần đăng nhập');
  const l = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'X-ABR': '1' }, body: JSON.stringify({ email: 'staff@netspace.vn', password: USERS['staff@netspace.vn'] }) });
  const cookie = l.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const r = await (await post(cookie, { url })).json();
  assert.equal(r.ok, true); assert.deepEqual(r.pages.map((p) => p.kind), ['trang_chu', 'gioi_thieu', 'dich_vu', 'doi_ngu', 'lien_he']);
  assert.ok(!r.pages.some((p) => p.url.includes('ngoai.vn')), 'không đọc website khác');
  assert.match(r.pages[1].text, /Thành lập năm 2015/); assert.match(r.pages[3].text, /Tổng Giám đốc/);
  assert.equal(r.org[0].legalName, 'Công ty Cổ phần Công nghệ & Truyền thông Không Gian Số', 'giữ GIÁ TRỊ dữ liệu tổ chức (tên pháp lý), không chỉ tên trường');
  const nf = await (await post(cookie, { url: url + 'khong-ton-tai' })).json(); assert.equal(nf.ok, false); assert.equal(nf.status, 404);
  assert.equal((await post(cookie, { url: 'ftp://x.vn' })).status, 400, 'chỉ http/https');
  console.log('Profile read: page selection, same-host links, text, org schema, 404 and auth passed.');
} finally { server.close(); site.close(); f.close(); }
