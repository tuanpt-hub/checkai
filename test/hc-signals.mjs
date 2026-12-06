import assert from 'node:assert/strict';
import { analyzeHtml, normPhone } from '../api/_lib/scan.js';
import { kgText, rdapServer, startPageSpeed, metaCheck, napCheck, linksCheck, linkState, speedCheck, entityCheck, domainCheck, kgCheck, registrableDomain, sourceHost, sourceType, sourceSummary, scoreSignals } from '../api/_lib/hc-signals.js';

// Trích giá trị liên hệ, thẻ chia sẻ và đường dẫn kênh từ HTML
assert.equal(normPhone('+84 24 3838 1234'), '02438381234'); assert.equal(normPhone('2026'), '');
const html = `<html lang="vi"><head><title>NetSpace – Công nghệ và truyền thông số</title><meta name="description" content="NetSpace vận hành nền tảng nội dung số và mạng lưới KOL cho doanh nghiệp tại Việt Nam.">
<link rel="canonical" href="https://netspace.vn/"><meta property="og:title" content="NetSpace"><meta property="og:image" content="https://netspace.vn/og.jpg">
<script type="application/ld+json">{"@type":"Organization","name":"NetSpace","telephone":"+84 24 3838 1234","email":"info@netspace.vn","address":{"streetAddress":"229 Tây Sơn","addressLocality":"Hà Nội"}}</script></head>
<body><p>Hotline 024 3838 1234 · info@netspace.vn</p><a href="https://www.facebook.com/netspaceco">FB</a><a href="https://facebook.com/">x</a><a href="https://www.youtube.com/@netspace">YT</a></body></html>`;
const a = analyzeHtml(html, 'https://netspace.vn/');
assert.deepEqual(a.contacts.phones, ['02438381234']); assert.deepEqual(a.contacts.emails, ['info@netspace.vn']);
assert.deepEqual(a.org.telephones, ['02438381234']); assert.equal(a.org.address, '229 Tây Sơn, Hà Nội');
assert.deepEqual(a.socialLinks, ['https://www.facebook.com/netspaceco', 'https://www.youtube.com/@netspace'], 'bỏ trang chủ mạng xã hội trống');
assert.equal(a.og.image, 'https://netspace.vn/og.jpg');

// Thẻ trang: đủ 6 thẻ → 4; noindex → 0 và gắn cờ
const home = { status: 200, ...a, xRobots: '' };
assert.equal(metaCheck(home).score, 4);
const ni = metaCheck({ ...home, robotsMeta: 'noindex, follow' }); assert.equal(ni.score, 0); assert.ok(ni.noindex);
assert.match(metaCheck({ ...home, og: {}, canonical: '' }).note, /thiếu canonical/);

// Liên hệ thống nhất: khớp → giữ điểm; lệch số điện thoại → tối đa 2
const scan = { at: '2026-12-06T00:00:00Z', https: true, home, about: null, robots: { found: true, bots: {} }, sitemap: { found: true, urls: 3 } };
assert.equal(napCheck(scan, [3, 'Có trên website: điện thoại.']).consistent, true);
const bad = napCheck({ ...scan, home: { ...home, contacts: { phones: ['0900000000'], emails: [] } } }, [3, 'x']);
assert.equal(bad.score, 2); assert.match(bad.note, /khác số trên trang/);

// Kênh chính thức: chỉ chấm khi xác minh được ít nhất một đường dẫn; 403 không tính là hỏng
assert.equal(linkState(404), 'dead'); assert.equal(linkState(403), 'blocked'); assert.equal(linkState(301), 'ok'); assert.equal(linkState(0), 'unknown');
assert.equal(linksCheck([{ url: 'https://facebook.com/a', state: 'blocked' }, { url: 'https://x.com/a', state: 'unknown' }]), null);
assert.equal(linksCheck([{ url: 'https://facebook.com/a', state: 'ok' }, { url: 'https://x.com/a', state: 'blocked' }]).score, 4);
assert.equal(linksCheck([{ url: 'https://facebook.com/a', state: 'ok' }, { url: 'https://youtube.com/@b', state: 'dead' }]).score, 0);

// Tốc độ, Wikidata, tuổi tên miền, Knowledge Graph
assert.equal(speedCheck({ performance: 92, lcpMs: 1800, cls: 0.01 }).score, 4); assert.match(speedCheck({ performance: 62, lcpMs: 163300, cls: 0 }).note, /hiện sau hơn 60 giây/); assert.match(speedCheck({ performance: 62, lcpMs: 12400 }).note, /hiện sau 12,4 giây/); assert.equal(speedCheck(null), null); assert.equal(speedCheck({ error: 'x' }), null);
assert.equal(entityCheck({ entities: [{ id: 'Q1', matched: true }], matchedId: 'Q1', wikipedia: { vi: 'NetSpace' } }).score, 4);
assert.match(entityCheck({ entities: [{ id: 'Q1', matched: true }], matchedId: 'Q1', wikipedia: {} }).note, /Chưa có bài Wikipedia/);
assert.equal(entityCheck({ entities: [{ id: 'Q2', matched: false }], matchedId: null }).score, 1);
assert.equal(domainCheck({ domain: 'netspace.vn', registered: '2015-03-10' }, '2026-12-06').score, 4);
assert.equal(domainCheck({ domain: 'x.vn', error: 'rdap_404' }), null);
assert.equal(kgCheck({ results: [{ name: 'NetSpace', url: 'https://www.netspace.vn/' }] }, 'NetSpace', 'netspace.vn').score, 4);
assert.equal(kgCheck({ results: [{ name: 'Netspace Angola' }] }, 'NetSpace', 'netspace.vn').score, 1);
assert.equal(kgCheck({ results: [{ name: 'Trường Đại học Mở Hà Nội' }] }, 'Đại Học Mở Hà Nội', 'hou.edu.vn').score, 3, 'tên chứa trọn tên thương hiệu');
assert.equal(kgCheck({ results: [{ name: 'Hanoi Open University', url: 'http://www.hou.edu.vn/' }] }, 'Đại Học Mở Hà Nội', 'hou.edu.vn').score, 4, 'khớp website');
assert.equal(kgCheck({ results: [{ name: 'Mở' }] }, 'Đại Học Mở Hà Nội', 'hou.edu.vn').score, 1, 'tên quá ngắn không tính là khớp');
assert.equal(kgCheck(null, 'NetSpace', 'netspace.vn'), null, 'không có khóa API: bỏ qua');
assert.equal(registrableDomain('shop.abc.com.vn'), 'abc.com.vn'); assert.equal(registrableDomain('www.netspace.vn'), 'netspace.vn'); assert.equal(registrableDomain('127.0.0.1'), '');

// Nguồn AI: tên miền thật của nguồn Gemini nằm ở tiêu đề; mỗi câu trả lời đếm một lần mỗi tên miền
assert.equal(sourceHost({ url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'vnexpress.net' }), 'vnexpress.net');
assert.equal(sourceType('netspace.vn', 'netspace.vn'), 'official'); assert.equal(sourceType('vi.wikipedia.org'), 'wiki'); assert.equal(sourceType('kol.gov.vn'), 'gov');
assert.equal(sourceType('masothue.com'), 'directory'); assert.equal(sourceType('www.facebook.com'.replace('www.', '')), 'social');
const sum = sourceSummary([
  { engine: 'claude', text: 'a', sources: [{ url: 'https://netspace.vn/gioi-thieu' }, { url: 'https://netspace.vn/lien-he' }, { url: 'https://vnexpress.net/x' }] },
  { engine: 'openai', text: 'b', sources: [{ url: 'https://vnexpress.net/y' }] },
  { engine: 'gemini', text: 'c', sources: [] },
  { engine: 'gemini', error: 'timeout' },
], 'netspace.vn');
assert.equal(sum.answered, 3); assert.equal(sum.withSources, 2); assert.equal(sum.byType.official, 1); assert.equal(sum.byType.news, 2);
assert.deepEqual(sum.top[0], { domain: 'vnexpress.net', type: 'news', answers: 2, engines: 2 });

// Báo cáo cũ (chưa có dữ liệu tra cứu): vẫn chấm được các mục suy ra từ dữ liệu quét, bỏ các mục cần tra cứu
const old = scoreSignals({ brand: 'NetSpace', domain: 'netspace.vn' }, scan);
assert.ok(old.web.some(c => c.id === 'meta') && !old.web.some(c => c.id === 'links' || c.id === 'speed')); assert.equal(old.identity.length, 0);
// Tuổi tên miền: lấy máy chủ RDAP của đúng đuôi tên miền từ danh bạ IANA (không qua rdap.org)
{
  let calls = 0; const fakeFetch = async () => { calls++; return Response.json({ services: [[['com', 'net'], ['https://rdap.verisign.com/com/v1/']], [['org'], ['http://x/', 'https://rdap.org-registry.example/']]] }); };
  assert.equal(await rdapServer('com', { fetchImpl: fakeFetch }), 'https://rdap.verisign.com/com/v1/');
  assert.equal(await rdapServer('org', { fetchImpl: fakeFetch }), 'https://rdap.org-registry.example/', 'ưu tiên https');
  assert.equal(await rdapServer('vn', { fetchImpl: fakeFetch }), null, 'đuôi chưa có RDAP: bỏ qua');
  assert.equal(calls, 1, 'danh bạ IANA chỉ tải một lần');
}
// PageSpeed: không có khóa thì không gọi; hết giờ ghi rõ mã lỗi
{
  const k = process.env.PAGESPEED_API_KEY; delete process.env.PAGESPEED_API_KEY;
  assert.equal(await startPageSpeed('https://netspace.vn/'), null);
  process.env.PAGESPEED_API_KEY = 'test'; process.env.PAGESPEED_API = 'http://127.0.0.1:9/psi';
  const old = globalThis.fetch; globalThis.fetch = (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(o.signal.reason)));
  const keepAlive = setTimeout(() => {}, 1000); // hẹn giờ của AbortSignal.timeout không giữ tiến trình chạy
  try { assert.deepEqual(await startPageSpeed('https://netspace.vn/', { timeoutMs: 50 }), { error: 'pagespeed_timeout_0s' }); }
  finally { clearTimeout(keepAlive); globalThis.fetch = old; if (k) process.env.PAGESPEED_API_KEY = k; else delete process.env.PAGESPEED_API_KEY; delete process.env.PAGESPEED_API; }
}
// Health Check miễn phí mặc định không hỏi Grok (chi phí cao); vẫn bật lại được bằng HC_ENGINES
{
  const { hcEngines } = await import('../api/_lib/hc.js');
  const keep = { g: process.env.AI_GATEWAY_API_KEY, e: process.env.HC_ENGINES };
  process.env.AI_GATEWAY_API_KEY = 'test-gateway'; delete process.env.HC_ENGINES;
  try {
    assert.deepEqual(hcEngines(), ['claude', 'openai', 'gemini', 'deepseek']);
    process.env.HC_ENGINES = 'claude,openai,gemini,grok,deepseek'; assert.ok(hcEngines().includes('grok'));
  } finally { if (keep.g) process.env.AI_GATEWAY_API_KEY = keep.g; else delete process.env.AI_GATEWAY_API_KEY; if (keep.e) process.env.HC_ENGINES = keep.e; else delete process.env.HC_ENGINES; }
}
// Giá trị gắn mã ngôn ngữ của Knowledge Graph: ưu tiên tiếng Việt, không bao giờ ra "[object Object]"
assert.equal(kgText([{ '@language': 'en', '@value': 'Hanoi Open University' }, { '@language': 'vi', '@value': 'Đại học Mở Hà Nội' }]), 'Đại học Mở Hà Nội');
assert.equal(kgText({ '@language': 'en', '@value': 'HOU' }), 'HOU'); assert.equal(kgText('NetSpace'), 'NetSpace'); assert.equal(kgText(null), '');
console.log('HC signals: contacts/meta/NAP/links/speed/Wikidata/domain/Knowledge Graph scoring and AI source summary passed.');
