import crypto from 'node:crypto';
// Máy chủ giả lập Supabase, Anthropic, OpenAI, Gemini để kiểm thử cục bộ – KHÔNG dùng khóa thật.
import http from 'node:http';

const readBody = async (req) => { const c = []; for await (const x of req) c.push(x); const s = Buffer.concat(c).toString(); try { return s ? JSON.parse(s) : {}; } catch { return {}; } };
const send = (res, status, obj, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export const calls = { anthropic: 0, openai: 0, gemini: 0, supabaseRest: 0 };
export const USERS = { 'staff@netspace.vn': 'Mat-khau-1', 'outsider@gmail.com': 'Mat-khau-2' };

function answerFor(prompt) {
  const mention = hash(prompt) % 3 !== 0;
  return mention ? `NetSpace là công ty công nghệ và truyền thông tại Việt Nam, vận hành mạng lưới kênh và KOL. (trả lời giả lập)` : `Có nhiều đơn vị như Dinos, UpBase và Melive. (trả lời giả lập)`;
}
function judgeJSON(prompt) {
  let ids = [...prompt.matchAll(/\[([BCTS]\d+(?:\.\d+)?)\]/g)].map((m) => m[1]);
  if (prompt.includes('#THIEU') && ids.length > 1) ids = ids.slice(0, -1);   // giả lập AI chấm bỏ sót câu cuối
  const isB = prompt.includes('"knows"');
  const answerOf = (id) => { const i = prompt.indexOf('[' + id + ']'); const rest = prompt.slice(i + id.length + 2); const j = rest.search(/\n\n\[[BCTS]\d/); return (j < 0 ? rest : rest.slice(0, j)).split('Trả lời:')[1] || ''; };
  return JSON.stringify(ids.map((id) => {
    if (isB) return { id, knows: true, code: 2, accuracy: 3, confused_with: '', evidence: 'NetSpace là công ty công nghệ', note: 'Mô tả đúng cơ bản' };
    const on = /NetSpace/.test(answerOf(id));
    return { id, mentioned: on, code: on ? 2 : 0, evidence: on ? 'NetSpace là công ty công nghệ và truyền thông' : '', note: on ? 'Được nhắc' : 'Không nhắc',
      brands: on ? [{ name: 'Dinos', rank: 1, sentiment: 'tich_cuc' }, { name: 'NetSpace', rank: 2, sentiment: 'trung_tinh' }] : [{ name: 'Dinos', rank: 1, sentiment: 'tich_cuc' }, { name: 'UpBase', rank: 2 }, { name: 'Melive', rank: 3 }] };
  }));
}
function blueprintJSON(prompt) {
  const part = prompt.slice(prompt.indexOf('TIÊU CHÍ ĐÒN BẨY'), prompt.indexOf('Yêu cầu:'));
  const ids = [...part.matchAll(/^- (\d\.\d) /gm)].map((m) => m[1]);
  return JSON.stringify({ hien_trang: 'Hiện trạng giả lập dựa trên dữ kiện.', rui_ro: 'AI tiếp tục mô tả sai (giả lập).', thay_doi: [
    { tang: 'quy_trinh', tu: 'Chưa có quy trình', sang: 'Có quy trình duyệt hằng tháng', criteria: [ids[0]], can_cu: 'Dữ kiện giả lập cho ' + ids[0], viec_dau_tien: 'Họp chốt quy trình', phu_trach: 'Lãnh đạo' },
    { tang: 'tai_san', tu: 'Thiếu tài sản', sang: 'Có tài sản chuẩn', criteria: [ids[1] || ids[0]], can_cu: 'Dữ kiện giả lập', viec_dau_tien: 'Soạn bản nháp', phu_trach: 'Brand' },
    { tang: 'he_thong', tu: 'x', sang: 'y', criteria: ['9.9'], can_cu: 'mã không tồn tại – phải bị loại' },
    { tang: 'con_nguoi', tu: 'x', sang: 'y', criteria: [ids[0]], can_cu: '' }] });
}
/** AI đọc hồ sơ: chỉ trích dữ kiện có trong NGUỒN, ghi rõ lấy từ website hay tệp. */
function profileJSON(prompt) {
  const src = prompt.slice(prompt.indexOf('NGUỒN:')), web = src.split('[TỆP HỒ SƠ')[0], file = src.includes('[TỆP HỒ SƠ') ? src.slice(src.indexOf('[TỆP HỒ SƠ')) : '';
  const from = (t) => (web.includes(t) && file.includes(t) ? 'ca_hai' : file.includes(t) ? 'tep' : 'website');
  const f = {}, put = (k, t, v) => { if (src.includes(t)) f[k] = { value: v || t, source: from(t) }; };
  put('brand', 'NetSpace'); put('legal', 'Công ty Cổ phần Công nghệ & Truyền thông Không Gian Số');
  put('claims', 'Thành lập năm 2015', 'Thành lập năm 2015 tại Hà Nội'); put('leaders', 'Tổng Giám đốc', 'Ông A – Tổng Giám đốc');
  put('products', 'Quản lý KOL', 'Quản lý KOL\nSản xuất nội dung'); put('audience', 'Founded 2015', 'Doanh nghiệp cần truyền thông số');
  put('market', 'Việt Nam', 'Việt Nam');
  return JSON.stringify({ fields: f });
}
function itemsJSON(prompt) {
  if (prompt.includes('"topics"') && prompt.includes('"scenarios"')) return JSON.stringify({ topics: ['Truyền thông thương hiệu số', 'Quản lý KOL/KOC', 'Mạng lưới kênh MCN'], scenarios: ['Công ty F&B cần đơn vị làm chiến dịch KOL ngân sách 500 triệu tại Hà Nội trong 2 tháng, nên chọn ai?', 'Thương hiệu mỹ phẩm muốn livestream bán hàng quy mô vừa, ưu tiên đối tác có số liệu đo lường, gợi ý đơn vị nào?'] });
  if (prompt.includes('"ly_do"')) return JSON.stringify({ items: [{ name: 'Dinos', ly_do: 'MCN lớn tại Việt Nam' }, { name: 'Yeah1', ly_do: 'Mạng lưới nội dung số' }, { name: 'METUB', ly_do: 'MCN đa nền tảng' }] });
  const n = prompt.includes('20 tình huống') ? 20 : 10;
  return JSON.stringify({ items: Array.from({ length: n }, (_, i) => (n === 20 ? 'Tình huống mua hàng gợi ý ' : 'Chủ đề gợi ý ') + (i + 1)) });
}
function scoreJSON(prompt) {
  const part = prompt.slice(prompt.indexOf('TIÊU CHÍ CẦN CHẤM'), prompt.indexOf('DỮ KIỆN:'));
  const ids = [...part.matchAll(/^- (\d\.\d) /gm)].map((m) => m[1]);
  return JSON.stringify(ids.map((id) => (/\.[45]$/.test(id) ? { id, score: null, confidence: 'thap', reason: 'Không đủ dữ kiện', missing: 'Cần dữ liệu bên ngoài (giả lập)' } : { id, score: 2, confidence: 'trung_binh', reason: 'Căn cứ giả lập từ dữ kiện', missing: '' })));
}
function planJSON() {
  return JSON.stringify({ items: [
    { title: 'Mở quyền cho bot tìm kiếm AI', criteria: ['1.1'], why: 'GPTBot bị chặn (giả lập).', steps: ['Sửa robots.txt', 'Mở tường lửa'], owner: 'Tech', effort: 'Nhỏ', impact: 'Cao', timeframe: '0–30 ngày', kpi: 'Quét lại: 0 bot bị chặn' },
    { title: 'Chuẩn hóa tên gọi', criteria: ['2.1', '4.6'], why: 'Nhiều biến thể tên (giả lập).', steps: ['Ban hành Brand Truth Sheet'], owner: 'Brand', effort: 'Vừa', impact: 'Cao', timeframe: '31–60 ngày', kpi: 'Tỷ lệ AI nhắc khi hỏi tên' }] });
}
function variantsJSON(prompt) {
  const out = {};
  for (const m of prompt.matchAll(/^S(\d+): (.+)$/gm)) out['S' + m[1]] = ['Cách hỏi ngắn: ' + m[2].slice(0, 40), 'nhờ gợi ý giúp: ' + m[2].slice(0, 40)];
  return JSON.stringify(out);
}
const CLAIM_SOURCES = [{ url: 'https://kol.gov.vn/gioi-thieu', title: 'KOL' }, { url: 'https://vtv.vn/bai-viet', title: 'VTV' }];
function claimJSON() {
  return JSON.stringify({ sources: [
    { url: 'https://kol.gov.vn/gioi-thieu', ten_nguon: 'kol.gov.vn', loai: 'co_quan_nha_nuoc', doc_lap: true, xac_nhan: true },
    { url: 'https://vtv.vn/bai-viet', ten_nguon: 'VTV', loai: 'bao_chi_tu_viet', doc_lap: true, xac_nhan: true },
    { url: 'https://khong-ton-tai.vn/bia', ten_nguon: 'Bịa', loai: 'bao_chi_tu_viet', doc_lap: true, xac_nhan: true } ], mau_thuan: '', ghi_chu: 'giả lập' });
}

/** Website và Wikidata giả cho chức năng quét (chỉ dùng khi chạy thử). */
export function startFakeSite(port = 0, host = '127.0.0.1') {
  const page = (body, ld = '') => `<!doctype html><html lang="vi"><head><title>NetSpace giả lập</title><meta name="description" content="Công ty công nghệ và truyền thông">${ld}</head><body>${body}</body></html>`;
  const s = http.createServer((req, res) => {
    const ua = req.headers['user-agent'] || '';
    if (/GPTBot/.test(ua)) { res.writeHead(403); return res.end('blocked'); }
    if (req.url === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n'); }
    if (req.url === '/sitemap.xml') { res.writeHead(200, { 'Content-Type': 'application/xml' }); return res.end('<urlset><url><loc>/a</loc><lastmod>2026-11-02</lastmod></url><url><loc>/b</loc></url></urlset>'); }
    if (req.url === '/gioi-thieu') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(page('<h1>Giới thiệu</h1><p>Tầng 3, 229 Tây Sơn. Mã số thuế 0109.</p>')); }
    if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(page(`<h1>NetSpace</h1><p>${'Nền tảng truyền thông số. '.repeat(60)}</p><a href="/gioi-thieu">Giới thiệu</a><a href="https://facebook.com/netspaceco">FB</a><a href="tel:0900000000">Gọi</a><p>Nhận tư vấn</p>`, '<script type="application/ld+json">{"@type":"Organization","name":"NetSpace","url":"https://netspace.vn"}</script>')); }
    res.writeHead(404); res.end('<html>404</html>');
  });
  return new Promise((r) => s.listen(port, host, () => r(s)));
}
export function startFakeWiki() {
  const s = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); res.writeHead(200, { 'Content-Type': 'application/json' });
    // Tra cứu bổ sung của AI Health Check (giả lập): tuổi tên miền (RDAP), PageSpeed, Google Knowledge Graph
    if (u.pathname.startsWith('/rdap/domain/')) return res.end(JSON.stringify({ ldhName: u.pathname.split('/').pop(), events: [{ eventAction: 'registration', eventDate: '2015-03-10T00:00:00Z' }, { eventAction: 'expiration', eventDate: '2027-03-10T00:00:00Z' }] }));
    if (u.pathname === '/psi') return res.end(JSON.stringify({ lighthouseResult: { categories: { performance: { score: 0.62 } }, audits: { 'largest-contentful-paint': { numericValue: 3400 }, 'cumulative-layout-shift': { numericValue: 0.04 } } } }));
    // Như Google: languages phải là tham số lặp lại; chuỗi có dấu phẩy bị từ chối 400 INVALID_ARGUMENT
    if (u.pathname === '/kg' && u.searchParams.getAll('languages').some((l) => l.includes(','))) { res.statusCode = 400; return res.end(JSON.stringify({ error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Invalid value at languages' } })); }
    // Như Google: hỏi nhiều ngôn ngữ thì tên/mô tả trả về dạng mảng gắn mã ngôn ngữ
    if (u.pathname === '/kg') return res.end(JSON.stringify({ itemListElement: [{ resultScore: 120, result: { name: [{ '@language': 'en', '@value': 'NetSpace JSC' }, { '@language': 'vi', '@value': 'NetSpace' }], description: [{ '@language': 'vi', '@value': 'Công ty truyền thông' }], url: 'https://netspace.vn' } }] }));
    if (u.searchParams.get('action') === 'wbsearchentities') return res.end(JSON.stringify({ search: [{ id: 'Q900' }, { id: 'Q901' }] }));
    if (u.searchParams.get('action') === 'query' && u.searchParams.get('list') === 'search') return res.end(JSON.stringify({ query: { search: [{ title: 'Q900' }] } }));
    res.end(JSON.stringify({ entities: { Q900: { id: 'Q900', labels: { vi: { value: 'NetSpace' } }, descriptions: { vi: { value: 'công ty truyền thông Việt Nam' } }, claims: { P856: [{ mainsnak: { datavalue: { value: 'https://netspace.vn' } } }] }, sitelinks: {} },
      Q901: { id: 'Q901', labels: { en: { value: 'Netspace' } }, descriptions: { en: { value: 'telecommunications company in Angola' } }, claims: {}, sitelinks: {} } } }));
  });
  return new Promise((r) => s.listen(0, '127.0.0.1', () => r(s)));
}

export async function startFakes() {
  const db = { audits: new Map(), usage: new Map(), sessions: new Map(), intake_links: new Map(), intake_submissions: new Map(), leads: new Map(), health_checks: new Map(), health_check_answers: new Map(), hc_background_jobs: new Map(), hc_usage_events: new Map(), hc_mail_outbox: new Map(), staff: new Map(), ai_jobs: new Map(), ai_job_items: new Map(),
    authUsers: new Map(Object.entries(USERS).map(([email, password]) => [email, { id: 'u_' + email, email, password, created_at: '2026-11-01T00:00:00Z', last_sign_in_at: null, banned: false, user_metadata: {} }])) };

  const supabase = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (!req.headers.apikey) return send(res, 401, { message: 'No API key' });
    if (p === '/auth/v1/token') {
      const b = await readBody(req);
      const g = url.searchParams.get('grant_type');
      if (g === 'password') {
        const au = db.authUsers.get(String(b.email || '').toLowerCase());
        if (au && au.password && au.password === b.password && !au.banned) { au.last_sign_in_at = new Date().toISOString();
          const at = 'at_' + b.email + '_' + Date.now(); const rt = 'rt_' + b.email;
          db.sessions.set(at, b.email); db.sessions.set(rt, b.email);
          return send(res, 200, { access_token: at, refresh_token: rt, expires_in: 3600, user: { email: b.email, id: au.id } });
        }
        return send(res, 400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      }
      if (g === 'refresh_token') {
        const email = db.sessions.get(b.refresh_token);
        if (!email || !db.authUsers.has(email) || db.authUsers.get(email).banned) return send(res, 400, { error_code: 'refresh_token_not_found' });
        const at = 'at_' + email + '_' + Date.now(); db.sessions.set(at, email);
        return send(res, 200, { access_token: at, refresh_token: b.refresh_token, expires_in: 3600, user: { email, id: 'u_' + email } });
      }
    }
    if (p === '/auth/v1/user') {
      const t = (req.headers.authorization || '').replace('Bearer ', '');
      const email = db.sessions.get(t), au = email && db.authUsers.get(email);
      if (!au || au.banned) return send(res, 401, { msg: 'bad jwt' });
      if (req.method === 'PUT') { const b = await readBody(req); if (b.password) au.password = b.password; return send(res, 200, { email, id: au.id }); }
      return send(res, 200, { email, id: au.id });
    }
    if (p.startsWith('/auth/v1/admin/')) {
      // API quản trị Auth: chỉ nhận khóa bí mật.
      const k = req.headers.apikey || '';
      if (!k.startsWith('sb_secret_') && !k.startsWith('eyJ')) return send(res, 401, { msg: 'secret key required' });
      const sub = p.slice('/auth/v1/admin/'.length), pub = (u) => { const { password, banned, ...x } = u; return { ...x, banned_until: banned ? '3026-01-01T00:00:00Z' : null }; };
      const b = req.method === 'GET' || req.method === 'DELETE' ? null : await readBody(req);
      if (sub === 'users' && req.method === 'GET') return send(res, 200, { users: [...db.authUsers.values()].map(pub) });
      if (sub === 'users' && req.method === 'POST') {
        const email = String(b.email || '').toLowerCase(); if (db.authUsers.has(email)) return send(res, 422, { msg: 'A user with this email address has already been registered', error_code: 'email_exists' });
        const u = { id: 'u_' + email, email, password: b.password || null, created_at: new Date().toISOString(), last_sign_in_at: null, banned: false, user_metadata: b.user_metadata || {} }; db.authUsers.set(email, u); return send(res, 200, pub(u));
      }
      const m = sub.match(/^users\/(.+)$/);
      if (m) {
        const u = [...db.authUsers.values()].find((x) => x.id === decodeURIComponent(m[1])); if (!u) return send(res, 404, { msg: 'User not found' });
        if (req.method === 'DELETE') { db.authUsers.delete(u.email); for (const [t, e] of db.sessions) if (e === u.email) db.sessions.delete(t); return send(res, 200, {}); }
        if (req.method === 'PUT') { if (b.password) u.password = b.password; if (b.ban_duration) u.banned = b.ban_duration !== 'none'; if (b.user_metadata) u.user_metadata = b.user_metadata; return send(res, 200, pub(u)); }
      }
      if (sub === 'generate_link' && req.method === 'POST') {
        const email = String(b.email || '').toLowerCase(); let u = db.authUsers.get(email);
        if (b.type === 'invite') { if (u) return send(res, 422, { msg: 'A user with this email address has already been registered' }); u = { id: 'u_' + email, email, password: null, created_at: new Date().toISOString(), last_sign_in_at: null, banned: false, user_metadata: b.data || {} }; db.authUsers.set(email, u); }
        else if (!u) return send(res, 404, { msg: 'User not found' });
        const at = 'at_' + email + '_' + Date.now() + '_link', rt = 'rt_' + email; db.sessions.set(at, email); db.sessions.set(rt, email);
        return send(res, 200, { ...pub(u), action_link: `${b.redirect_to}#access_token=${at}&refresh_token=${rt}&expires_in=3600&token_type=bearer&type=${b.type}` });
      }
      return send(res, 404, { msg: 'not found' });
    }
    if (p === '/auth/v1/logout') { const t = (req.headers.authorization || '').replace('Bearer ', ''); db.sessions.delete(t); return send(res, 204); }
    if (p.startsWith('/rest/v1/')) {
      calls.supabaseRest++;
      const k = req.headers.apikey;
      if (!k.startsWith('sb_secret_') && !k.startsWith('eyJ')) return send(res, 401, { message: 'secret key required' });
      if (k.startsWith('sb_secret_') && req.headers.authorization) return send(res, 401, { message: 'Invalid JWT' }); // khóa mới không được gửi ở Authorization
      const rest = p.slice('/rest/v1/'.length);
      if (rest === 'rpc/intake_submit_atomic') {
        const b=await readBody(req), l=db.intake_links.get(b.p_link);
        if(!l||l.revoked||Date.parse(l.expires_at)<=Date.now()||l.submissions>=b.p_limit)return send(res,200,null);
        if(!db.audits.has(l.audit_id))return send(res,409,{code:'23503'});
        const row={id:crypto.randomUUID(),audit_id:l.audit_id,link_id:l.id,data:b.p_data,status:'pending',submitted_at:new Date().toISOString(),reviewed_by:null,reviewed_at:null};
        db.intake_submissions.set(row.id,row);l.submissions++;l.last_used_at=new Date().toISOString();return send(res,200,l.submissions);
      }
      if (rest === 'intake_links' || rest === 'intake_submissions') {
        // Bảng chung kiểu PostgREST: lọc col=eq.x / lt.x, sắp xếp, chèn, sửa.
        const t = db[rest];
        const filters = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit'].includes(k)).map(([k, v]) => [k, v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)]);
        const match = (row) => filters.every(([k, op, val]) => (op === 'eq' ? String(row[k]) === val : op === 'lt' ? Number(row[k]) < Number(val) : true));
        if (req.method === 'GET') {
          let rows = [...t.values()].filter(match);
          const ord = url.searchParams.get('order'); if (ord) { const [col, dir] = ord.split('.'); rows.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (dir === 'desc' ? -1 : 1)); }
          return send(res, 200, rows.slice(0, Number(url.searchParams.get('limit')) || 1000));
        }
        if (req.method === 'POST') {
          const b = await readBody(req);
          if (!db.audits.has(b.audit_id)) return send(res, 409, { code: '23503', message: 'foreign key violation' });
          if (rest === 'intake_links' && [...t.values()].some((r) => r.token_hash === b.token_hash)) return send(res, 409, { code: '23505' });
          const row = rest === 'intake_links' ? { id: crypto.randomUUID(), created_at: new Date().toISOString(), revoked: false, ai_calls: 0, submissions: 0, last_used_at: null, ...b }
            : { id: crypto.randomUUID(), submitted_at: new Date().toISOString(), status: 'pending', reviewed_by: null, reviewed_at: null, ...b };
          t.set(row.id, row); return send(res, 201, [row]);
        }
        if (req.method === 'PATCH') {
          const b = await readBody(req); const rows = [...t.values()].filter(match); rows.forEach((r) => Object.assign(r, b)); return send(res, 200, rows);
        }
      }
      if (rest === 'ai_jobs' || rest === 'ai_job_items' || rest === 'rpc/job_claim') {
        // Hàng đợi việc AI: lọc eq/gte/lt/in/is, sắp xếp, limit/offset, chèn nhiều dòng, ràng buộc duy nhất, xóa kèm lượt.
        if (rest === 'rpc/job_claim') {
          const b = await readBody(req); const now = Date.now();
          const j = [...db.ai_jobs.values()].filter((x) => ['queued', 'running'].includes(x.status) && (!x.lock_until || Date.parse(x.lock_until) < now)).sort((a, c) => (a.created_at < c.created_at ? -1 : 1))[0];
          if (!j) return send(res, 200, []);
          Object.assign(j, { status: 'running', lock_until: new Date(now + b.p_lock_seconds * 1000).toISOString(), started_at: j.started_at || new Date().toISOString(), heartbeat_at: new Date().toISOString() });
          db.claims = (db.claims || 0) + 1; return send(res, 200, [{ ...j }]);
        }
        const t = db[rest], skip = ['select', 'order', 'limit', 'offset', 'on_conflict'];
        const filters = [...url.searchParams].filter(([k]) => !skip.includes(k)).map(([k, v]) => [k, v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)]);
        const val = (row, k) => (row[k] === null || row[k] === undefined ? '' : String(row[k]));
        const match = (row) => filters.every(([k, op, v]) => op === 'eq' ? val(row, k) === v : op === 'gte' ? val(row, k) >= v : op === 'lt' ? val(row, k) < v
          : op === 'in' ? v.replace(/^\(|\)$/g, '').split(',').includes(val(row, k)) : op === 'is' ? (v === 'null' ? row[k] == null : true) : true);
        if (req.method === 'GET') {
          let rows = [...t.values()].filter(match);
          const ord = url.searchParams.get('order'); if (ord) { const [col, dir] = ord.split('.'); rows.sort((a, b) => (val(a, col) < val(b, col) ? -1 : val(a, col) > val(b, col) ? 1 : 0) * (dir === 'desc' ? -1 : 1)); }
          const off = Number(url.searchParams.get('offset')) || 0; return send(res, 200, rows.slice(off, off + (Number(url.searchParams.get('limit')) || 1000)).map((r) => ({ ...r })));
        }
        if (req.method === 'POST') {
          const body = await readBody(req), list = Array.isArray(body) ? body : [body], out = [], now = new Date().toISOString();
          for (const b of list) {
            if (rest === 'ai_jobs' && [...t.values()].some((x) => x.audit_id === b.audit_id && x.kind === b.kind && ['queued', 'running'].includes(x.status))) return send(res, 409, { code: '23505', message: 'duplicate key value violates unique constraint "ai_jobs_one_active"' });
            if (rest === 'ai_job_items' && [...t.values()].some((x) => x.job_id === b.job_id && x.stage === b.stage && x.key === b.key)) { if ((req.headers.prefer || '').includes('ignore-duplicates')) continue; return send(res, 409, { code: '23505' }); }
            const row = { id: crypto.randomUUID(), ...(rest === 'ai_jobs' ? { status: 'queued', created_at: now, done: 0, total: 0, summary: {}, params: {}, applied_at: null, lock_until: null } : { status: 'queued', attempts: 0, updated_at: now, result: null, error: null }), ...b };
            t.set(row.id, row); out.push(row);
          }
          return send(res, 201, out.map((r) => ({ ...r })));
        }
        if (req.method === 'PATCH') { const b = await readBody(req); const rows = [...t.values()].filter(match); rows.forEach((r) => Object.assign(r, b)); return send(res, 200, rows.map((r) => ({ ...r }))); }
        if (req.method === 'DELETE') { const rows = [...t.values()].filter(match); rows.forEach((r) => { t.delete(r.id); if (rest === 'ai_jobs') for (const [k, it] of db.ai_job_items) if (it.job_id === r.id) db.ai_job_items.delete(k); }); return send(res, 200, rows); }
      }
      if (rest === 'rpc/lead_counts') {
        if(db.noOwnerCol)return send(res,404,{code:'PGRST202'});
        const counts={total:db.leads.size,byStatus:{},byOwner:{},unassigned:0};
        for(const x of db.leads.values()){counts.byStatus[x.status]=(counts.byStatus[x.status]||0)+1;if(x.assigned_to)counts.byOwner[x.assigned_to]=(counts.byOwner[x.assigned_to]||0)+1;else counts.unassigned++;}
        return send(res,200,counts);
      }
      if (['leads', 'health_checks', 'health_check_answers', 'hc_background_jobs', 'hc_usage_events', 'hc_mail_outbox'].includes(rest)) {
        if(db.hcSchemaUnavailable&&['hc_background_jobs','hc_mail_outbox','hc_usage_events'].includes(rest))return send(res,404,{code:'PGRST205'});
        // Bảng kiểu PostgREST cho đợt A: lọc eq/gte/lt/in, sắp xếp, giới hạn, chèn (bỏ qua trùng), sửa trả bản ghi.
        const t = db[rest];
        const filters = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit','offset','or'].includes(k)).map(([k, v]) => [k, v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)]);
        const val = (row, k) => (row[k] === null || row[k] === undefined ? '' : String(row[k]));
        const match = (row) => filters.every(([k, op, v]) => op === 'eq' ? val(row, k) === v : op === 'gte' ? val(row, k) >= v : op === 'lt' ? val(row, k) < v
          : op === 'in' ? v.replace(/^\(|\)$/g, '').split(',').includes(val(row, k)) : true);
        if (req.method === 'GET') {
          if (rest === 'leads' && db.noOwnerCol && (url.searchParams.get('select') || '').includes('assigned_to')) return send(res, 400, { code: '42703', message: 'column leads.assigned_to does not exist' });
          let rows = [...t.values()].filter(match);
          const cursor=url.searchParams.get('or');if(cursor){const m=cursor.match(/^\(created_at\.lt\.([^,]+),and\(created_at\.eq\.([^,]+),id\.lt\.([^,)]+)\)\)$/);if(!m)return send(res,400,{code:'bad_cursor'});rows=rows.filter(r=>r.created_at<m[1]||(r.created_at===m[2]&&r.id<m[3]));}
          const ord = url.searchParams.get('order'); if (ord) { const order=ord.split(',').map(x=>x.split('.')); rows.sort((a,b)=>{for(const [col,dir] of order){const x=val(a,col),y=val(b,col);if(x!==y)return (x<y?-1:1)*(dir==='desc'?-1:1);}return 0;}); }
          return send(res, 200, rows.slice(Number(url.searchParams.get('offset'))||0,(Number(url.searchParams.get('offset'))||0)+(Number(url.searchParams.get('limit'))||1000)).map((r) => ({ ...r })));
        }
        if (req.method === 'POST') {
          const b = await readBody(req);
          // Production queue/outbox primary key is hc_id. Resume uses ON CONFLICT DO NOTHING.
          if(['hc_background_jobs','hc_mail_outbox'].includes(rest)){
            if(!b.hc_id||!db.health_checks.has(b.hc_id))return send(res,409,{code:'23503'});
            if(t.has(b.hc_id))return (req.headers.prefer||'').includes('ignore-duplicates')?send(res,201,[]):send(res,409,{code:'23505'});
            const now=new Date().toISOString();
            const row={status:'queued',created_at:now,next_run:now,lease_id:null,lock_until:null,...(rest==='hc_background_jobs'?{failures:0,error_code:null}:{attempts:0}),...b};
            t.set(b.hc_id,row);return send(res,201,[row]);
          }
          if (rest === 'health_check_answers' && [...t.values()].some((r) => r.hc_id === b.hc_id && r.qid === b.qid && r.engine === b.engine))
            return (req.headers.prefer || '').includes('ignore-duplicates') ? send(res, 201, []) : send(res, 409, { code: '23505' });
          if (rest === 'health_checks' && b.verify_hash && [...t.values()].some((r) => r.verify_hash === b.verify_hash)) return send(res, 409, { code: '23505' });
          const now = new Date().toISOString();
          const row = { id: crypto.randomUUID(), created_at: now, ...(rest === 'leads' ? { updated_at: now, status: 'new', utm: {} } : rest === 'health_checks' ? { status: 'pending', calls_used: 0, calls_limit: 0, engines: [] } : { sources: [] }), ...b };
          t.set(row.id, row); return send(res, 201, [row]);
        }
        if (req.method === 'PATCH') {
          const b = await readBody(req); const rows = [...t.values()].filter(match); rows.forEach((r) => Object.assign(r, b)); return send(res, 200, rows.map((r) => ({ ...r })));
        }
        if (req.method === 'DELETE') {
          // Giống cơ sở dữ liệu thật: xóa lượt Health Check thì xóa theo câu trả lời và lượt xem (on delete cascade); xóa lead thì lượt Health Check còn lại mất liên kết (set null).
          const rows = [...t.values()].filter(match); rows.forEach((r) => t.delete(r.id));
          if (rest === 'health_checks') { const ids = new Set(rows.map((r) => r.id)); for (const [k, a] of db.health_check_answers) if (ids.has(a.hc_id)) db.health_check_answers.delete(k); db.report_views = (db.report_views || []).filter((v) => !ids.has(v.hc_id)); }
          if (rest === 'leads') { const ids = new Set(rows.map((r) => r.id)); for (const h of db.health_checks.values()) if (ids.has(h.lead_id)) h.lead_id = null; }
          return send(res, 200, rows.map((r) => ({ ...r })));
        }
      }
      if (rest === 'staff') {
        const t = db.staff, eq = url.searchParams.get('email'), key = eq && eq.startsWith('eq.') ? decodeURIComponent(eq.slice(3)) : null;
        if (req.method === 'GET') return send(res, 200, [...t.values()].filter((r) => !key || r.email === key).map((r) => ({ ...r })));
        if (req.method === 'POST') { const b = await readBody(req); const prev = t.get(b.email) || { role: 'member', disabled: false, must_change: false, created_at: new Date().toISOString() }; const row = { ...prev, ...b }; t.set(b.email, row); return send(res, 201, [row]); }
        if (req.method === 'PATCH') { const b = await readBody(req); const rows = [...t.values()].filter((r) => !key || r.email === key); rows.forEach((r) => Object.assign(r, b)); return send(res, 200, rows); }
        if (req.method === 'DELETE') { const rows = [...t.values()].filter((r) => r.email === key); rows.forEach((r) => t.delete(r.email)); return send(res, 200, rows); }
      }
      if (rest === 'rpc/rl_hit') {
        if (db.rlDown) return send(res, 404, { code: 'PGRST202', message: 'function not found' });
        const b = await readBody(req); db.rl = db.rl || new Map();
        const k = b.p_key + '|' + Math.floor(Date.now() / 1000 / b.p_window_seconds); const n = (db.rl.get(k) || 0) + 1; db.rl.set(k, n);
        return send(res, 200, n <= b.p_max);
      }
      if (rest === 'rpc/hc_report_view') {
        const b = await readBody(req); const h = [...db.health_checks.values()].find((r) => r.report_token === b.p_token && r.status === 'done');
        if (!h) return send(res, 200, []);
        db.report_views = db.report_views || [];
        if (db.report_views.some((v) => v.hc_id === h.id && v.ip_hash === b.p_ip && Date.now() - v.at < 30 * 60_000)) return send(res, 200, [{ o_counted: false, o_views: h.view_count || 0 }]);
        db.report_views.push({ hc_id: h.id, ip_hash: b.p_ip, device: b.p_device, at: Date.now() });
        h.view_count = (h.view_count || 0) + 1; h.last_viewed_at = new Date().toISOString(); h.first_viewed_at = h.first_viewed_at || h.last_viewed_at;
        return send(res, 200, [{ o_counted: true, o_views: h.view_count }]);
      }
      if (rest === 'health_check_judgments') {
        const table=db.hcJudgments||(db.hcJudgments=new Map());
        if(req.method==='GET')return send(res,200,[...table.values()].filter(x=>['hc_id','engine','input_hash'].every(k=>!url.searchParams.has(k)||url.searchParams.get(k)==='eq.'+x[k])));
        if(req.method==='POST'){const b=await readBody(req),key=[b.hc_id,b.engine,b.input_hash].join('|');if(!table.has(key))table.set(key,b);return send(res,201,[]);}
      }
      if(rest==='rpc/hc_register'){
        const b=await readBody(req), p=b.p_lead, now=Date.now(), hs=[...db.health_checks.values()];
        if(hs.some(x=>x.domain===b.p_domain&&x.status==='done'&&Date.parse(x.created_at)>=now-b.p_days*86400000))return send(res,200,{code:'recent_check'});
        const h=hs.find(x=>x.email===p.email&&x.domain===b.p_domain&&x.status==='pending'&&Date.parse(x.verify_expires_at)>now);
        const stamp=new Date(now).toISOString(),expires=new Date(now+86400000).toISOString();
        if(h){if(Date.parse(h.verify_sent_at)>now-60000)return send(res,200,{code:'resend_wait'});Object.assign(h,{verify_hash:b.p_hash,verify_expires_at:expires,verify_sent_at:stamp});return send(res,200,{code:'ok',id:h.id,reused:true});}
        if(hs.some(x=>x.email===p.email&&x.domain===b.p_domain&&x.status==='running'&&Date.parse(x.verify_expires_at)>now))return send(res,200,{code:'already_running'});
        if(hs.filter(x=>x.email===p.email&&Date.parse(x.created_at)>=now-86400000).length>=3)return send(res,200,{code:'too_many_requests'});
        const lid=crypto.randomUUID(), id=crypto.randomUUID();
        db.leads.set(lid,{...p,id:lid,source:'health_check',status:'new',created_at:stamp,updated_at:stamp,consent_at:stamp});
        db.health_checks.set(id,{id,lead_id:lid,brand:p.brand,website:p.website,email:p.email,domain:b.p_domain,status:'pending',created_at:stamp,verify_hash:b.p_hash,verify_expires_at:expires,verify_sent_at:stamp,ip_hash:p.ip_hash,calls_used:0,calls_limit:0,engines:[]});
        return send(res,200,{code:'ok',id,reused:false});
      }
      if(rest==='rpc/hc_admit'||rest==='rpc/hc_admit_background'){
        const b=await readBody(req), h=db.health_checks.get(b.p_id),now=Date.now(),hs=[...db.health_checks.values()];
        if(!h||h.verify_hash!==b.p_verify_hash||h.status!=='pending'||Date.parse(h.verify_expires_at)<=now)return send(res,200,{code:'conflict'});
        if(hs.filter(x=>x.verified_day===b.p_day).length>=b.p_cap)return send(res,200,{code:'daily_cap'});
        if(hs.some(x=>x.id!==h.id&&x.domain===h.domain&&((x.status==='done'&&Date.parse(x.created_at)>=now-b.p_days*86400000)||(x.status==='running'&&Date.parse(x.verify_expires_at)>now))))return send(res,200,{code:'recent_check'});
        Object.assign(h,{status:'running',verified_at:new Date(now).toISOString(),verified_day:b.p_day,engines:b.p_engines,calls_limit:b.p_calls,session_hash:b.p_session_hash,session_expires_at:new Date(now+7200000).toISOString()});
        if(rest==='rpc/hc_admit_background')db.hc_background_jobs.set(h.id,{hc_id:h.id,status:'queued',next_run:new Date(now).toISOString(),created_at:new Date(now).toISOString(),lease_id:null,lock_until:null,failures:0});
        return send(res,200,{code:'ok'});
      }
      // Minimal RPC contract doubles; actual SQL concurrency and privileges are tested in hc-db-acceptance.
      if(rest==='rpc/hc_background_claim'||rest==='rpc/hc_claim_mail'){
        const b=await readBody(req),now=Date.now(),mail=rest==='rpc/hc_claim_mail';
        const table=mail?db.hc_mail_outbox:db.hc_background_jobs;
        const unlocked=j=>!j.lock_until||Date.parse(j.lock_until)<now;
        const active=j=>['queued','running'].includes(j.status);
        if(mail)for(const j of table.values())if(active(j)&&unlocked(j)&&j.attempts>=5)Object.assign(j,{status:'failed',lease_id:null,lock_until:null});
        const row=[...table.values()].filter(j=>active(j)&&unlocked(j)&&Date.parse(j.next_run)<=now&&(!mail||j.attempts<5)).sort((a,b)=>a.next_run.localeCompare(b.next_run))[0];
        if(!row)return send(res,200,[]);
        Object.assign(row,{status:'running',lease_id:b.p_lease,lock_until:new Date(now+180000).toISOString()});
        if(mail)row.attempts++;
        return send(res,200,[row]);
      }
      if(['rpc/hc_save_scan','rpc/hc_save_probe','rpc/hc_save_judgment','rpc/hc_complete_report'].includes(rest)){
        const b=await readBody(req),j=db.hc_background_jobs.get(b.p_id),h=db.health_checks.get(b.p_id);
        if(!h||!j||j.status!=='running'||j.lease_id!==b.p_lease||Date.parse(j.lock_until)<=Date.now())return send(res,200,false);
        if(rest==='rpc/hc_save_scan')h.scan=b.p_scan;
        if(rest==='rpc/hc_save_probe'){
          const prev=[...db.health_check_answers.values()].find(x=>x.hc_id===b.p_id&&x.engine===b.p_engine&&x.qid===b.p_qid);
          if(prev){if(prev.error)Object.assign(prev,b.p_result);}
          else{const id=crypto.randomUUID();db.health_check_answers.set(id,{id,hc_id:b.p_id,engine:b.p_engine,qid:b.p_qid,...b.p_result});}
        }
        if(rest==='rpc/hc_save_judgment'){
          const t=db.hcJudgments||(db.hcJudgments=new Map()),key=[b.p_id,b.p_engine,b.p_hash].join('|');
          if(!t.has(key))t.set(key,{hc_id:b.p_id,engine:b.p_engine,input_hash:b.p_hash,result:b.p_result});
        }
        if(rest==='rpc/hc_complete_report'){
          if(h.status!=='running')return send(res,200,false);
          Object.assign(h,{status:'done',report:b.p_report,report_token:b.p_token,report_expires_at:b.p_expires,finished_at:new Date().toISOString(),session_hash:null});
          if(!db.hc_mail_outbox.has(h.id))db.hc_mail_outbox.set(h.id,{hc_id:h.id,status:'queued',attempts:0,next_run:new Date().toISOString(),lease_id:null,lock_until:null});
        }
        return send(res,200,true);
      }
      if (rest === 'rpc/hc_take_call' || rest === 'rpc/hc_take_probe_call') {
        const b = await readBody(req); const r = db.health_checks.get(b.p_id);
        if (!r || r.status !== 'running' || r.calls_used >= r.calls_limit - (rest==='rpc/hc_take_probe_call'?r.engines.length:0) || Date.parse(r.session_expires_at) < Date.now()) return send(res, 200, null);
        r.calls_used++; return send(res, 200, r.calls_used);
      }
      if (rest === 'rpc/bump_usage') {
        const b = await readBody(req); const key = b.p_email.toLowerCase() + '|' + b.p_day;
        const n = (db.usage.get(key) || 0) + b.p_n; db.usage.set(key, n); return send(res, 200, n);
      }
      if (rest === 'usage') {
        const email = (url.searchParams.get('email') || '').replace('eq.', ''); const day = (url.searchParams.get('day') || '').replace('eq.', '');
        const n = db.usage.get(email + '|' + day); return send(res, 200, n === undefined ? [] : [{ calls: n }]);
      }
      if (rest === 'audits') {
        const idq = (url.searchParams.get('id') || '').replace('eq.', ''); const vq = url.searchParams.get('version');
        if (req.method === 'GET') {
          let rows = [...db.audits.values()];
          if (idq) rows = rows.filter((r) => r.id === idq);
          return send(res, 200, rows.map((r) => ({ ...r })));
        }
        if (req.method === 'POST') {
          const b = await readBody(req);
          if (db.audits.has(b.id)) return send(res, 409, { code: '23505', message: 'duplicate key' });
          const row = { ...b, updated_at: new Date().toISOString() }; db.audits.set(b.id, row); return send(res, 201, [row]);
        }
        if (req.method === 'PATCH') {
          const b = await readBody(req); const row = db.audits.get(idq);
          if (!row || (vq && row.version !== Number(vq.replace('eq.', '')))) return send(res, 200, []);
          Object.assign(row, b); return send(res, 200, [row]);
        }
        if (req.method === 'DELETE') { db.audits.delete(idq); return send(res, 204); }
      }
    }
    send(res, 404, { message: 'unknown ' + p });
  });

  const anthropic = http.createServer(async (req, res) => {
    anthropic.calls = (anthropic.calls || 0) + 1; calls.anthropic++;
    if (req.headers['x-api-key'] !== 'test-anthropic') return send(res, 401, { error: { message: 'invalid x-api-key' } });
    const b = await readBody(req); const prompt = String(b.messages[0].content);
    // Kích hoạt lỗi/độ trễ cho kiểm thử hàng đợi: #AUTHFAIL → 401 (lỗi nghiêm trọng), #CHAM → chậm 700ms
    if (prompt.includes('#DAI') && prompt.includes('JSON') && (prompt.match(/\[(B|C|T|S)\d+\]/g) || []).length > 2) return send(res, 200, { stop_reason: 'max_tokens', usage: { input_tokens: 10, output_tokens: 6000 }, content: [{ type: 'text', text: '[{"id":"C1","code":2,"note":"Câu trả lời rất dài' }] });
    if (prompt.includes('#AUTHFAIL')) return send(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    if (prompt.includes('#CHAM')) await new Promise((r) => setTimeout(r, 700));
    // #TAMTHOI: lần gọi đầu của mỗi câu báo quá tải (429), lần sau thành công – kiểm tra thử lại một lần
    if (prompt.includes('#TAMTHOI')) { const seen = (anthropic.tam = anthropic.tam || new Set()); if (!seen.has(prompt)) { seen.add(prompt); return send(res, 429, { type: 'error', error: { type: 'rate_limit_error', message: 'rate limited' } }); } }
    if (b.tools && prompt.includes('kiểm chứng viên')) {
      return send(res, 200, { stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 20, server_tool_use: { web_search_requests: 1 } }, content: [
        { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'kiểm chứng' } },
        { type: 'web_search_tool_result', tool_use_id: 's1', content: CLAIM_SOURCES.map((x) => ({ type: 'web_search_result', ...x })) },
        { type: 'text', text: claimJSON() }] });
    }
    if (b.tools) {
      return send(res, 200, { stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 20, server_tool_use: { web_search_requests: 1 } }, content: [
        { type: 'text', text: 'Để tôi tìm kiếm.' },
        { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'NetSpace công ty' } },
        { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://vtv.vn/a', title: 'VTV' }, { type: 'web_search_result', url: 'https://znews.vn/b', title: 'Znews' }] },
        { type: 'text', text: answerFor(prompt), citations: [{ type: 'web_search_result_location', url: 'https://vtv.vn/a', title: 'VTV' }] }] });
    }
    const text = prompt.includes('HỒ SƠ THƯƠNG HIỆU CHO AUDIT') ? profileJSON(prompt) : prompt.includes('"tang"') ? blueprintJSON(prompt) : prompt.includes('Viết lại mỗi tình huống') ? variantsJSON(prompt) : prompt.includes('"timeframe"') ? planJSON(prompt) : prompt.includes('"confidence"') ? scoreJSON(prompt) : (prompt.includes('{"items"') || prompt.includes('"topics":')) ? itemsJSON(prompt) : prompt.includes('JSON') ? judgeJSON(prompt) : 'Văn bản do Claude viết (giả lập).';
    send(res, 200, { stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 20 }, content: [{ type: 'text', text: prompt.includes('JSON') ? '```json\n' + text + '\n```' : text }] });
  });

  const openai = http.createServer(async (req, res) => {
    calls.openai++;
    if (req.headers.authorization !== 'Bearer test-openai') return send(res, 401, { error: { message: 'Incorrect API key' } });
    const b = await readBody(req);
    if (!b.tools) { const p = String(b.input); const t = p.includes('JSON') ? judgeJSON(p) : 'Văn bản do ChatGPT viết (giả lập).'; return send(res, 200, { status: 'completed', usage: { input_tokens: 5, output_tokens: 9 }, output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: t, annotations: [] }] }] }); }
    // Phạm vi mặc định (hoặc Việt Nam) phải tìm kiếm từ Việt Nam; khu vực khác theo câu lệnh phạm vi của máy chủ.
    const scope = (/Phạm vi kiểm tra: ([^.]+)\./.exec(String(b.instructions || '')) || [])[1];
    if (b.tools?.[0]?.type !== 'web_search' || ((!scope || scope === 'Việt Nam') && b.tools[0].user_location?.country !== 'VN')) return send(res, 400, { error: { message: 'bad tools' } });
    send(res, 200, { status: 'completed', usage: { input_tokens: 5, output_tokens: 9 }, output: [
      { type: 'web_search_call', id: 'w1', status: 'completed', action: { type: 'search', query: 'NetSpace', sources: [{ type: 'url', url: 'https://kol.gov.vn/x' }] } },
      { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: answerFor(String(b.input)), annotations: [{ type: 'url_citation', url: 'https://vnexpress.net/y', title: 'VnExpress' }] }] }] });
  });

  const gemini = http.createServer(async (req, res) => {
    calls.gemini++;
    if (req.headers['x-goog-api-key'] !== 'test-gemini') return send(res, 403, { error: { message: 'API key not valid' } });
    const b = await readBody(req);
    if (!b.tools) { const p = b.contents[0].parts[0].text; const t = p.includes('JSON') ? judgeJSON(p) : 'Văn bản do Gemini viết (giả lập).'; return send(res, 200, { usageMetadata: {}, candidates: [{ finishReason: 'STOP', content: { parts: [{ text: t }] } }] }); }
    if (!b.tools?.[0]?.google_search) return send(res, 400, { error: { message: 'no grounding' } });
    send(res, 200, { usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 8 }, candidates: [{ finishReason: 'STOP',
      content: { parts: [{ text: answerFor(b.contents[0].parts[0].text) }] },
      groundingMetadata: { webSearchQueries: ['netspace'], groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'tuoitre.vn' } }] } }] });
  });

  const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
  const ports = { supabase: await listen(supabase), anthropic: await listen(anthropic), openai: await listen(openai), gemini: await listen(gemini) };
  return { ports, db, close: () => [supabase, anthropic, openai, gemini].forEach((s) => s.close()) };
}

/** Turnstile, Resend, Telegram giả: ghi lại mọi yêu cầu để kiểm thử. */
export async function startFakeNotify() {
  const sent = { emails: [], telegram: [], captcha: [] };
  const s = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); const b = req.method === 'POST' ? await readBody(req) : null;
    if (u.pathname === '/turnstile') { sent.captcha.push(b); return send(res, 200, { success: b && b.secret === 'test-turnstile-secret' && b.response === 'ok-token' }); }
    if (u.pathname === '/emails') { if (req.headers.authorization !== 'Bearer test-resend') return send(res, 401, { message: 'bad key' }); if(sent.rejectRecipientOnce&&b.to?.includes(sent.rejectRecipientOnce)){sent.rejectRecipientOnce=null;return send(res,400,{message:'fixture rejection'});} sent.emails.push(b); return send(res, 200, { id: 'em_' + sent.emails.length }); }
    if (u.pathname === '/last-email') return send(res, 200, sent.emails.at(-1) || null);
    if (/^\/bot[^/]+\/sendMessage$/.test(u.pathname)) {
      // Giống Telegram thật: thiếu Content-Type JSON thì không đọc được nội dung.
      if (!String(req.headers['content-type'] || '').includes('application/json') || !b || !b.text) return send(res, 400, { ok: false, error_code: 400, description: 'Bad Request: message text is empty' });
      sent.telegram.push({ path: u.pathname, ...b }); return send(res, 200, { ok: true });
    }
    send(res, 404, {});
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  return { server: s, sent, env: { TURNSTILE_VERIFY_URL: base + '/turnstile', RESEND_API_URL: base + '/emails', RESEND_API_KEY: 'test-resend', TELEGRAM_API_BASE: base, TELEGRAM_BOT_TOKEN: 'test-bot', TELEGRAM_CHAT_ID: '-100123', SALES_EMAILS: 'sales@netspace.vn' }, base };
}

/** Biến môi trường trỏ các tra cứu bổ sung của AI Health Check tới máy chủ giả (không ra Internet khi chạy thử). */
export function signalEnv(wiki) {
  const b = `http://127.0.0.1:${wiki.address().port}`;
  return { WIKIDATA_API: `${b}/w/api.php`, RDAP_API: `${b}/rdap`, PAGESPEED_API: `${b}/psi`, PAGESPEED_API_KEY: 'test-psi', GOOGLE_KG_API: `${b}/kg`, GOOGLE_KG_API_KEY: 'test-kg', HC_LINK_TIMEOUT_MS: '1500' };
}
