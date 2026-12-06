/**
 * Tín hiệu bổ sung cho AI Health Check – KHÔNG gọi mô hình AI, không tốn token.
 * collectSignals: các lượt tra cứu mạng (kênh chính thức, Wikidata, tuổi tên miền, PageSpeed, Google Knowledge Graph).
 * scoreSignals:   chấm điểm thuần từ dữ liệu quét đã lưu (không gọi mạng) – báo cáo cũ thiếu dữ liệu thì bỏ qua mục đó.
 */
import { safeFetch } from './safe-fetch.js';
import { entityLookup } from './op-entity.js';
import '../../public/evidence.js';

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const envInt = (k, d) => { const n = parseInt(process.env[k], 10); return Number.isFinite(n) && n > 0 ? n : d; };
const DAY = 86400000;
const cut = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);

/* ---------------- Tra cứu mạng ---------------- */

/** Mở thử đường dẫn kênh chính thức. 404/410 = hỏng; 401/403/429/999 = nền tảng chặn kiểm tra tự động (không tính là hỏng). */
export function linkState(status) {
  if (status >= 200 && status < 400) return 'ok';
  if (status === 404 || status === 410) return 'dead';
  if ([401, 403, 429, 999].includes(status)) return 'blocked';
  return 'unknown';
}
async function checkLinks(urls, deadline) {
  const per = envInt('HC_LINK_TIMEOUT_MS', 6000);
  return Promise.all(urls.slice(0, 8).map(async (url) => {
    const r = await safeFetch(url, { userAgent: BROWSER, maxBytes: 32_000, timeoutMs: per, deadline: Math.min(deadline, Date.now() + per) })
      .catch(() => ({ status: 0 }));
    return { url: cut(url, 300), status: r.status || 0, state: linkState(r.status || 0) };
  }));
}

/** Tên miền đăng ký (bỏ tên miền con), xử lý các đuôi hai cấp phổ biến: com.vn, edu.vn, co.uk… */
export function registrableDomain(host) {
  if (/^\d+(\.\d+){3}$/.test(String(host || '')) || String(host || '').includes(':')) return ''; // địa chỉ IP: không có tên miền để tra
  const parts = String(host || '').toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const two = parts.slice(-2).join('.');
  const SECOND = /^(com|net|org|edu|gov|ac|info|biz|name|pro|health|int|co|or|ne|go|id)\.[a-z]{2}$/;
  return SECOND.test(two) ? parts.slice(-3).join('.') : two;
}
/** Mã lỗi gọn kèm lý do Google trả về (không bao giờ chứa khóa API) – lưu vào kết quả và ghi log để chẩn đoán. */
async function apiError(prefix, r) {
  let why = '';
  try { const j = await r.json(); const e = j && j.error; why = e ? [e.status, e.message].filter(Boolean).join(': ') : ''; } catch { /* không phải JSON */ }
  return `${prefix}_${r.status}${why ? ' ' + cut(why.replace(/key=[^&\s]+/gi, 'key=***'), 140) : ''}`;
}
const UA_SIG = 'NetSpace-BrandAI/1.0 (+https://brand.ai.vn)';

/* Tuổi tên miền: tra thẳng máy chủ RDAP của nhà quản lý đuôi tên miền theo danh bạ của IANA (rdap.org từ chối máy chủ đám mây). */
let rdapBootstrap = null;
export async function rdapServer(tld, { fetchImpl = fetch } = {}) {
  if (!rdapBootstrap) {
    rdapBootstrap = (async () => {
      const r = await fetchImpl(process.env.RDAP_BOOTSTRAP || 'https://data.iana.org/rdap/dns.json', { headers: { 'User-Agent': UA_SIG, Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
      if (!r.ok) throw Object.assign(new Error('bootstrap'), { code: `rdap_bootstrap_${r.status}` });
      const map = new Map();
      for (const [tlds, urls] of (await r.json()).services || []) { const u = (urls || []).find(x => /^https:/i.test(x)) || (urls || [])[0]; if (u) tlds.forEach(t => map.set(String(t).toLowerCase(), u.replace(/\/?$/, '/'))); }
      return map;
    })().catch((e) => { rdapBootstrap = null; throw e; });
  }
  return (await rdapBootstrap).get(String(tld).toLowerCase()) || null;
}
async function rdapAge(domain, deadline) {
  const base = process.env.RDAP_API ? process.env.RDAP_API.replace(/\/$/, '') + '/' : await rdapServer(domain.split('.').pop());
  if (!base) return { domain, error: 'rdap_unsupported' };
  const r = await fetch(`${base}domain/${encodeURIComponent(domain)}`, { headers: { 'User-Agent': UA_SIG, Accept: 'application/rdap+json, application/json' }, signal: AbortSignal.timeout(Math.max(1000, Math.min(8000, deadline - Date.now()))) });
  if (!r.ok) return { domain, error: `rdap_${r.status}` };
  const j = await r.json();
  const ev = (j.events || []).find(e => /registration/i.test(e.eventAction || ''));
  const t = ev && Date.parse(ev.eventDate);
  return Number.isFinite(t) ? { domain, registered: new Date(t).toISOString().slice(0, 10) } : { domain, error: 'no_registration_date' };
}

/**
 * Google PageSpeed (di động) thường mất 20–40 giây: bắt đầu NGAY khi lượt kiểm tra bắt đầu, chạy song song với bước quét website,
 * với thời gian chờ riêng (mặc định 60 giây) – không dùng chung ngân sách của các tra cứu nhanh.
 */
export function startPageSpeed(url, { timeoutMs = envInt('HC_PAGESPEED_TIMEOUT_MS', 60000) } = {}) {
  const key = process.env.PAGESPEED_API_KEY;
  if (!key || !url || process.env.HC_SIGNALS === '0') return Promise.resolve(null);
  return (async () => {
    const u = new URL(process.env.PAGESPEED_API || 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
    u.searchParams.set('url', url); u.searchParams.set('strategy', 'mobile'); u.searchParams.set('category', 'performance'); u.searchParams.set('key', key);
    const r = await fetch(u, { signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) return { error: await apiError('pagespeed', r) };
    const j = await r.json(), lh = j.lighthouseResult || {}, a = lh.audits || {};
    const perf = lh.categories && lh.categories.performance && lh.categories.performance.score;
    return Number.isFinite(perf) ? { performance: Math.round(perf * 100), lcpMs: Math.round((a['largest-contentful-paint'] || {}).numericValue || 0) || null,
      cls: Number.isFinite((a['cumulative-layout-shift'] || {}).numericValue) ? Math.round(a['cumulative-layout-shift'].numericValue * 1000) / 1000 : null } : { error: 'pagespeed_no_score' };
  })().catch((e) => ({ error: e && e.name === 'TimeoutError' ? `pagespeed_timeout_${Math.round(timeoutMs / 1000)}s` : cut((e && (e.code || e.message)) || 'error', 80) }));
}
/** Khi hỏi nhiều ngôn ngữ, Knowledge Graph trả giá trị dạng [{"@language":"vi","@value":"…"}]: lấy tiếng Việt, rồi tiếng Anh. */
export function kgText(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  const list = Array.isArray(v) ? v : [v];
  const pick = (lang) => list.find(x => x && typeof x === 'object' && x['@language'] === lang);
  const hit = pick('vi') || pick('en') || list.find(x => typeof x === 'string' || (x && x['@value']));
  return typeof hit === 'string' ? hit : hit && typeof hit['@value'] === 'string' ? hit['@value'] : '';
}
async function knowledgeGraph(brand, deadline) {
  const key = process.env.GOOGLE_KG_API_KEY; if (!key) return null;
  const u = new URL(process.env.GOOGLE_KG_API || 'https://kgsearch.googleapis.com/v1/entities:search');
  // API nhận nhiều ngôn ngữ bằng tham số lặp lại (languages=vi&languages=en), không nhận chuỗi phân tách bằng dấu phẩy
  u.searchParams.set('query', brand); u.searchParams.append('languages', 'vi'); u.searchParams.append('languages', 'en'); u.searchParams.set('limit', '5'); u.searchParams.set('key', key);
  const r = await fetch(u, { signal: AbortSignal.timeout(Math.max(1000, Math.min(8000, deadline - Date.now()))) });
  if (!r.ok) return { error: await apiError('kg', r) };
  const j = await r.json();
  return { results: (j.itemListElement || []).slice(0, 5).map(x => { const e = x.result || {}; return { name: cut(kgText(e.name), 120), description: cut(kgText(e.description), 160), url: cut(kgText(e.url), 300), score: Math.round(x.resultScore || 0) }; }) };
}

/** Chạy mọi tra cứu song song trong một ngân sách thời gian; lỗi từng mục được ghi lại (và ghi log), không làm hỏng lượt kiểm tra. */
export async function collectSignals(hc, scan, { budgetMs = envInt('HC_SIGNALS_BUDGET_MS', 25000), speed = null } = {}) {
  if (!scan || scan.error || process.env.HC_SIGNALS === '0') return null;
  const deadline = Date.now() + budgetMs;
  const safe = (p) => p.catch((e) => ({ error: e && e.name === 'TimeoutError' ? 'timeout' : cut((e && (e.code || e.message)) || 'error', 80) }));
  const links = [...new Set([...((scan.home && scan.home.socialLinks) || []), ...((scan.about && scan.about.socialLinks) || [])])];
  const host = (() => { try { return new URL(scan.finalUrl || scan.url).hostname; } catch { return hc.domain || ''; } })();
  const [linkRows, entity, domain, speedR, kg] = await Promise.all([
    links.length ? safe(checkLinks(links, deadline)) : Promise.resolve([]),
    safe(entityLookup({ names: [hc.brand].filter(Boolean), website: scan.finalUrl || hc.website })),
    registrableDomain(host) ? safe(rdapAge(registrableDomain(host), deadline)) : Promise.resolve(null),
    speed || startPageSpeed(scan.finalUrl || scan.url),
    safe(knowledgeGraph(hc.brand, deadline)),
  ]);
  const out = { at: new Date().toISOString(), links: Array.isArray(linkRows) ? linkRows : [], entity, domain, speed: speedR, kg };
  // Ghi log mã lỗi (không có khóa API, không có dữ liệu khách) để xem trên Vercel
  const failed = Object.entries({ entity, domain, speed: speedR, kg }).filter(([, v]) => v && v.error).map(([k, v]) => `${k}=${v.error}`);
  if (failed.length) console.warn('[hc-signals]', String(hc.id || '').slice(0, 8), failed.join(' | '));
  return out;
}

/* ---------------- Chấm điểm (thuần, không gọi mạng) ---------------- */

const host = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const normName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

/** Thẻ trang và lập chỉ mục: noindex là lỗi nghiêm trọng; còn lại đếm các thẻ AI và mạng xã hội dùng để hiểu trang. */
export function metaCheck(home) {
  if (!home || home.status !== 200) return null;
  const noindex = /noindex/i.test(`${home.robotsMeta || ''} ${home.xRobots || ''}`);
  const t = (home.title || '').length, d = (home.description || '').length, og = home.og || {};
  const items = [['tiêu đề trang', t >= 10 && t <= 70, t ? `tiêu đề ${t} ký tự` : null], ['mô tả', d >= 50 && d <= 170, d ? `mô tả ${d} ký tự` : null],
    ['canonical', !!home.canonical], ['khai báo ngôn ngữ', !!home.lang], ['tiêu đề chia sẻ (og:title)', !!og.title], ['ảnh chia sẻ (og:image)', !!og.image]];
  if (noindex) return { score: 0, note: 'Trang chủ đặt noindex: Google và AI có thể không lập chỉ mục trang. Cần gỡ ngay.', noindex: true };
  const okN = items.filter(x => x[1]).length, miss = items.filter(x => !x[1]);
  const score = okN === 6 ? 4 : okN === 5 ? 3 : okN >= 3 ? 2 : okN >= 1 ? 1 : 0;
  const hint = miss.map(x => x[2] ? `${x[0]} chưa chuẩn (${x[2]})` : `thiếu ${x[0]}`);
  return { score, note: `Không chặn lập chỉ mục. Đạt ${okN}/6 thẻ${hint.length ? ': ' + hint.join('; ') : ''}.` };
}

/** Liên hệ và định danh: có đủ thông tin không (2.6) và có thống nhất giữa trang với dữ liệu có cấu trúc không. */
export function napCheck(scan, base) {
  const pages = [scan.home, scan.about].filter(p => p && p.status === 200);
  if (!pages.length || !base) return null;
  let [score, note] = base;
  const pagePhones = new Set(pages.flatMap(p => (p.contacts && p.contacts.phones) || [])), pageEmails = new Set(pages.flatMap(p => (p.contacts && p.contacts.emails) || []));
  const org = pages.map(p => p.org).filter(Boolean).find(o => o.telephones || o.emails);
  if (!org) return { score, note }; // dữ liệu quét cũ: chỉ có phần hiện diện
  const issues = [];
  const schemaPhones = org.telephones || [], schemaEmails = org.emails || [];
  if (schemaPhones.length && pagePhones.size && !schemaPhones.some(p => pagePhones.has(p))) issues.push(`số điện thoại khai báo cho AI (${schemaPhones[0]}) khác số trên trang (${[...pagePhones][0]})`);
  if (schemaEmails.length && pageEmails.size && !schemaEmails.some(e => pageEmails.has(e))) issues.push(`email khai báo cho AI (${schemaEmails[0]}) khác email trên trang (${[...pageEmails][0]})`);
  const homePhones = (scan.home && scan.home.contacts && scan.home.contacts.phones) || [], aboutPhones = (scan.about && scan.about.contacts && scan.about.contacts.phones) || [];
  if (homePhones.length && aboutPhones.length && !homePhones.some(p => aboutPhones.includes(p))) issues.push('trang chủ và trang giới thiệu ghi số điện thoại khác nhau');
  const declared = !!(schemaPhones.length || schemaEmails.length || org.address);
  if (issues.length) { score = Math.min(score, 2); note += ` Chưa thống nhất: ${issues.join('; ')}.`; }
  else if (!declared) { score = Math.min(score, 3); note += ' Dữ liệu có cấu trúc chưa khai báo điện thoại, email, địa chỉ để AI đối chiếu.'; }
  else note += ' Thông tin liên hệ thống nhất giữa trang và dữ liệu có cấu trúc.';
  return { score, note, consistent: !issues.length };
}

export function linksCheck(rows) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const n = rows.length, dead = rows.filter(r => r.state === 'dead'), ok = rows.filter(r => r.state === 'ok').length, blocked = rows.filter(r => r.state === 'blocked').length;
  if (!ok && !dead.length) return null; // không xác minh được đường dẫn nào (nền tảng chặn hoặc không phản hồi): không chấm
  const score = !dead.length ? 4 : dead.length / n <= 0.34 ? 2 : 0;
  const parts = [`${ok}/${n} đường dẫn mở được`];
  if (blocked) parts.push(`${blocked} nền tảng chặn kiểm tra tự động (không tính là hỏng)`);
  if (n - ok - blocked - dead.length > 0) parts.push(`${n - ok - blocked - dead.length} không phản hồi kịp`);
  if (dead.length) parts.push(`hỏng: ${dead.map(r => host(r.url) + new URL(r.url).pathname).slice(0, 3).join(', ')}`);
  return { score, note: parts.join('; ') + '. Chỉ kiểm tra đường dẫn còn mở được, chưa xác minh tích xanh.', dead: dead.length };
}

export function speedCheck(sp) {
  if (!sp || sp.error || !Number.isFinite(sp.performance)) return null;
  const p = sp.performance, score = p >= 90 ? 4 : p >= 75 ? 3 : p >= 50 ? 2 : p >= 30 ? 1 : 0;
  return { score, note: `Điểm hiệu năng di động (Google PageSpeed): ${p}/100${sp.lcpMs ? (sp.lcpMs > 60000 ? '; nội dung chính hiện sau hơn 60 giây' : `; nội dung chính hiện sau ${(sp.lcpMs / 1000).toFixed(1).replace('.', ',')} giây`) : ''}${sp.cls != null ? `; độ xê dịch bố cục ${String(sp.cls).replace('.', ',')}` : ''}.` };
}

export function entityCheck(ent) {
  if (!ent || ent.error || !Array.isArray(ent.entities)) return null;
  const s = globalThis.CheckAIEvidence.fromEntity(ent)['2.5'];
  if (!s) return null;
  let [score, note] = s;
  const wiki = ent.wikipedia || {};
  if (ent.matchedId) note += wiki.vi ? ` Có bài Wikipedia tiếng Việt “${cut(wiki.vi, 80)}”.` : wiki.en ? ` Có bài Wikipedia tiếng Anh “${cut(wiki.en, 80)}”, chưa có bản tiếng Việt.` : ' Chưa có bài Wikipedia.';
  return { score, note, sameName: ent.entities.filter(e => !e.matched).length };
}

export function domainCheck(d, at) {
  if (!d || d.error || !d.registered) return null;
  const years = (Date.parse(at || Date.now()) - Date.parse(d.registered)) / (365.25 * DAY);
  if (!Number.isFinite(years) || years < 0) return null;
  const score = years >= 5 ? 4 : years >= 2 ? 3 : years >= 1 ? 2 : 1;
  return { score, note: `Tên miền ${d.domain} đăng ký từ ${d.registered.split('-').reverse().join('/')} (${years >= 1 ? Math.floor(years) + ' năm' : 'dưới 1 năm'}). Tên miền lâu năm là một tín hiệu uy tín với công cụ tìm kiếm.` };
}

export function kgCheck(kg, brand, domain) {
  if (!kg || kg.error || !Array.isArray(kg.results)) return null;
  const want = normName(brand), byUrl = kg.results.find(r => r.url && (host(r.url) === domain || host(r.url).endsWith('.' + domain)));
  // Tên gần đúng: bỏ tiền tố/hậu tố pháp lý chung ("Trường", "Công ty cổ phần", "JSC"…) rồi so khớp nguyên tên.
  // Không so "chứa trong" để tránh nhận nhầm thực thể khác cùng gốc tên (vd. "Netspace Angola").
  const core = (n) => normName(n).replace(/^(truong|cong ty co phan|cong ty tnhh|cong ty|ctcp|tap doan)\s+/, '').replace(/\s+(jsc|co ltd|ltd|corporation|corp|inc|group)$/, '').trim();
  const close = (n) => { const x = core(n); return !!x && x === core(brand); };
  const byName = kg.results.find(r => close(r.name));
  if (byUrl) return { score: 4, note: `Google nhận diện thực thể “${byUrl.name}”${byUrl.description ? ` (${byUrl.description})` : ''} trỏ đúng website.` };
  if (byName) return { score: 3, note: `Google có thực thể cùng tên “${byName.name}”${byName.description ? ` (${byName.description})` : ''} nhưng chưa gắn website.` };
  if (kg.results.length) return { score: 1, note: `Google chưa nhận diện thương hiệu; kết quả gần nhất là thực thể khác: ${kg.results.slice(0, 2).map(r => r.name).join(', ')}.` };
  return { score: 0, note: 'Google chưa có thực thể (Knowledge Graph) cho thương hiệu.' };
}

/**
 * Danh sách mục kiểm tra bổ sung cho báo cáo.
 * web: bổ sung vào "Kiểm tra kỹ thuật website"; identity: mục "Nhận diện ngoài website".
 */
export function scoreSignals(hc, scan) {
  const out = { web: [], identity: [], flags: {} };
  if (!scan || scan.error || !scan.home) return out;
  const ev = globalThis.CheckAIEvidence.fromScan(scan), sig = scan.signals || {};
  const push = (list, id, name, r) => { if (r) list.push({ id, name, score: r.score, note: cut(r.note, 400) }); };
  const meta = metaCheck(scan.home); push(out.web, 'meta', 'Thẻ trang và lập chỉ mục', meta); if (meta && meta.noindex) out.flags.noindex = true;
  if (ev['1.5']) push(out.web, '1.5', 'Độ mới nội dung', { score: ev['1.5'][0], note: ev['1.5'][1] });
  const nap = napCheck(scan, ev['2.6']); push(out.web, '2.6', 'Thông tin liên hệ và định danh thống nhất', nap); if (nap && nap.consistent === false) out.flags.napMismatch = true;
  const lk = linksCheck(sig.links); push(out.web, 'links', 'Kênh chính thức còn hoạt động', lk); if (lk && lk.dead) out.flags.deadLinks = true;
  push(out.web, 'speed', 'Tốc độ trang trên di động', speedCheck(sig.speed));
  const ent = entityCheck(sig.entity); push(out.identity, '2.5', 'Thực thể trên Wikidata và Wikipedia', ent); if (ent && !sig.entity.matchedId) out.flags.noEntity = true;
  push(out.identity, 'kg', 'Thực thể trên Google (Knowledge Graph)', kgCheck(sig.kg, hc.brand, hc.domain));
  push(out.identity, 'domain', 'Tuổi tên miền', domainCheck(sig.domain, scan.at));
  return out;
}

/* ---------------- Nguồn AI đang dùng (từ câu trả lời đã có, không gọi thêm) ---------------- */
const NEWS = /(^|\.)(vnexpress\.net|tuoitre\.vn|thanhnien\.vn|dantri\.com\.vn|vietnamnet\.vn|znews\.vn|zingnews\.vn|cafef\.vn|cafebiz\.vn|vneconomy\.vn|baomoi\.com|nld\.com\.vn|laodong\.vn|tienphong\.vn|vov\.vn|vtv\.vn|vietnamplus\.vn|nhandan\.vn|baochinhphu\.vn|plo\.vn|kenh14\.vn|genk\.vn|ictnews\.vn|vnreview\.vn|doanhnhansaigon\.vn|forbes\.com\.vn|theleader\.vn|nguoiduatin\.vn|baodautu\.vn|thesaigontimes\.vn|reuters\.com|bloomberg\.com|techinasia\.com|e27\.co)$/;
const SOCIALS = /(^|\.)(facebook\.com|fb\.com|youtube\.com|youtu\.be|linkedin\.com|tiktok\.com|instagram\.com|x\.com|twitter\.com|zalo\.me|threads\.net)$/;
const WIKI = /(^|\.)(wikipedia\.org|wikidata\.org|wikiwand\.com)$/;
const DIRECTORY = /(^|\.)(masothue\.com|thongtindoanhnghiep\.co|trangvangvietnam\.com|yellowpages\.vn|hosocongty\.vn|infodoanhnghiep\.com|crunchbase\.com|glassdoor\.com|itviec\.com|topcv\.vn|vietnamworks\.com|google\.com|maps\.google\.com)$/;
export const SOURCE_TYPES = { official: 'Website chính thức', news: 'Báo chí', gov: 'Cơ quan nhà nước', social: 'Mạng xã hội', wiki: 'Wikipedia/Wikidata', directory: 'Danh bạ, hồ sơ doanh nghiệp', other: 'Trang khác' };

/** Tên miền thật của một nguồn (Gemini trả đường dẫn chuyển hướng; tên miền nằm ở tiêu đề). */
export function sourceHost(src) {
  let u; try { u = new URL(src && src.url); } catch { return ''; }
  if (!/^https?:$/.test(u.protocol)) return '';
  const h = u.hostname.toLowerCase().replace(/^www\./, '');
  if (h === 'vertexaisearch.cloud.google.com') { const t = String((src && src.title) || '').trim().toLowerCase().replace(/^www\./, ''); return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? t : ''; }
  return h;
}
export function sourceType(h, brandDomain) {
  if (!h) return null;
  if (brandDomain && (h === brandDomain || h.endsWith('.' + brandDomain))) return 'official';
  return NEWS.test(h) ? 'news' : SOCIALS.test(h) ? 'social' : WIKI.test(h) ? 'wiki' : /\.gov(\.[a-z]{2})?$/.test(h) ? 'gov' : DIRECTORY.test(h) ? 'directory' : 'other';
}
/** Tổng hợp: mỗi câu trả lời đếm một lần cho mỗi tên miền; tỷ lệ theo nhóm là % câu trả lời có dùng nhóm đó. */
export function sourceSummary(answers, brandDomain) {
  const rows = (answers || []).filter(a => a && !a.error && typeof a.text === 'string' && a.text.trim());
  const dom = new Map(), types = Object.fromEntries(Object.keys(SOURCE_TYPES).map(k => [k, 0]));
  let withSources = 0;
  for (const a of rows) {
    const hosts = new Set((Array.isArray(a.sources) ? a.sources : []).map(sourceHost).filter(Boolean));
    if (!hosts.size) continue; withSources++;
    const seenType = new Set();
    for (const h of hosts) { const t = sourceType(h, brandDomain); const x = dom.get(h) || { domain: h, type: t, answers: 0, engines: new Set() }; x.answers++; x.engines.add(a.engine); dom.set(h, x); seenType.add(t); }
    for (const t of seenType) types[t]++;
  }
  const top = [...dom.values()].sort((a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain)).slice(0, 10).map(x => ({ domain: x.domain, type: x.type, answers: x.answers, engines: x.engines.size }));
  return { answered: rows.length, withSources, domains: dom.size, byType: types, top };
}
