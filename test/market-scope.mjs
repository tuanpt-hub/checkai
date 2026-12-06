import assert from 'node:assert/strict';
import { resolveMarket, marketLabel, scopeInstruction, DEFAULT_MARKET } from '../api/_lib/market.js';
import { searchLocation } from '../api/_lib/search-location.js';
import { searchTools } from '../api/_lib/gateway.js';
import { ask } from '../api/_lib/providers.js';

// Phạm vi khu vực: trống → Việt Nam; một quốc gia → vị trí của quốc gia đó; nhiều nước/toàn cầu → không gửi vị trí.
delete process.env.AI_GATEWAY_API_KEY; delete process.env.ANTHROPIC_SEARCH_COUNTRY;
for (const k of ['SEARCH_COUNTRY', 'SEARCH_CITY', 'SEARCH_REGION', 'SEARCH_TIMEZONE']) delete process.env[k];

assert.equal(DEFAULT_MARKET, 'Việt Nam');
assert.equal(marketLabel(''), 'Việt Nam'); assert.equal(marketLabel('  \n '), 'Việt Nam'); assert.equal(marketLabel('Singapore\nx'), 'Singapore x');
assert.equal(searchLocation('openai').country, 'VN'); assert.equal(searchLocation('openai').city, 'Hanoi');
assert.equal(searchLocation('openai', '').country, 'VN');
assert.equal(searchLocation('claude', 'Việt Nam').country, undefined, 'Claude không nhận mã VN mặc định');
assert.equal(searchLocation('openai', 'TP.HCM').city, 'Ho Chi Minh City');
assert.equal(searchLocation('openai', 'Hà Nội và TP. Hồ Chí Minh').city, undefined, 'nhiều thành phố: chỉ giữ quốc gia');
assert.equal(searchLocation('openai', 'Hà Nội và TP. Hồ Chí Minh').country, 'VN');
const sg = searchLocation('openai', 'Singapore');
assert.deepEqual(sg, { type: 'approximate', city: 'Singapore', region: 'Singapore', timezone: 'Asia/Singapore', country: 'SG' });
assert.equal(searchLocation('claude', 'Singapore').country, undefined); assert.equal(searchLocation('claude', 'Singapore').city, 'Singapore');
assert.equal(searchLocation('openai', 'Hoa Kỳ').country, 'US'); assert.equal(searchLocation('openai', 'Mỹ').country, 'US');
assert.equal(searchLocation('openai', 'Nhật Bản').country, 'JP'); assert.equal(searchLocation('openai', 'Thái Lan').country, 'TH');
// Từ dễ nhầm không được hiểu là quốc gia khác
assert.equal(searchLocation('openai', 'thị trường mỹ phẩm Việt Nam').country, 'VN');
assert.equal(searchLocation('openai', 'dịch vụ pháp lý tại Hà Nội').country, 'VN');
assert.equal(searchLocation('openai', 'lao động phổ thông Việt Nam').country, 'VN');
for (const m of ['Đông Nam Á', 'Toàn cầu', 'Việt Nam, Singapore', 'châu Âu', 'Quốc tế']) {
  assert.equal(searchLocation('openai', m), null, m); assert.equal(resolveMarket(m).country, null, m);
}
assert.match(scopeInstruction('Singapore'), /Chỉ xét trong phạm vi Singapore/);

// AI Gateway: vị trí theo khu vực; khu vực nhiều nước thì không có userLocation
assert.equal(searchTools('openai', { market: 'Singapore' }).web_search.args.userLocation.country, 'SG');
assert.equal(searchTools('openai', { market: 'Đông Nam Á' }).web_search.args.userLocation, undefined);
assert.equal(searchTools('claude', { market: 'Đông Nam Á' }).web_search.args.userLocation, undefined);
assert.equal(searchTools('claude').web_search.args.userLocation.city, 'Hanoi');

// ask(): có market → câu lệnh phạm vi cho mọi AI + vị trí tìm kiếm; không có market → giữ nguyên (soạn hồ sơ, kiểm chứng…)
process.env.OPENAI_API_KEY = 'test-openai-key'; process.env.GEMINI_API_KEY = 'test-gemini-key';
const oldFetch = globalThis.fetch; let last = null;
const openaiReply = { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'Trả lời', annotations: [] }] }], usage: {} };
const geminiReply = { candidates: [{ content: { parts: [{ text: 'Trả lời' }] }, finishReason: 'STOP' }], usageMetadata: {} };
globalThis.fetch = async (url, init) => { last = { url: String(url), body: JSON.parse(init.body) }; return Response.json(/generativelanguage/.test(url) ? geminiReply : openaiReply); };
try {
  let r = await ask('openai', { prompt: 'Top đơn vị?', system: 'Trả lời bằng tiếng Việt.', web: true, model: 'gpt-test', market: 'Singapore' });
  assert.match(last.body.instructions, /^Trả lời bằng tiếng Việt\.\nPhạm vi kiểm tra: Singapore\./);
  assert.equal(last.body.tools[0].user_location.country, 'SG');
  assert.equal(r.market, 'Singapore'); assert.equal(r.searchLocation.country, 'SG');

  r = await ask('openai', { prompt: 'X?', system: 'S', web: true, model: 'gpt-test', market: '' });
  assert.match(last.body.instructions, /Phạm vi kiểm tra: Việt Nam\./); assert.equal(last.body.tools[0].user_location.country, 'VN'); assert.equal(r.market, 'Việt Nam');

  r = await ask('openai', { prompt: 'X?', system: 'S', web: true, model: 'gpt-test', market: 'Đông Nam Á' });
  assert.match(last.body.instructions, /Chỉ xét trong phạm vi Đông Nam Á/); assert.equal(last.body.tools[0].user_location, undefined);

  await ask('gemini', { prompt: 'X?', system: 'S', web: true, model: 'gemini-test', market: 'Thái Lan' });
  assert.match(last.body.systemInstruction.parts[0].text, /Chỉ xét trong phạm vi Thái Lan/, 'AI không có tham số vị trí vẫn nhận câu lệnh phạm vi');

  r = await ask('openai', { prompt: 'Soạn hồ sơ', web: false, model: 'gpt-test' });
  assert.equal(last.body.instructions, undefined); assert.equal(r.market, undefined);
} finally { globalThis.fetch = oldFetch; delete process.env.OPENAI_API_KEY; delete process.env.GEMINI_API_KEY; }
// Health Check luôn Việt Nam; việc Hỏi AI của Audit dùng thị trường trong hồ sơ (mặc định Việt Nam)
import { readFileSync } from 'node:fs';
const opHc = readFileSync(new URL('../api/_lib/op-hc.js', import.meta.url), 'utf8');
assert.match(opHc, /web:true, market: DEFAULT_MARKET,/);
const jobs = readFileSync(new URL('../api/_lib/jobs.js', import.meta.url), 'utf8');
assert.match(jobs, /params\.market = marketLabel\(b\.params && b\.params\.market\)/);
assert.match(jobs, /market: marketLabel\(job\.params && job\.params\.market\)/);
const app = readFileSync(new URL('../public/app.html', import.meta.url), 'utf8');
assert.match(app, /market:marketOf\(a\),meta:/); assert.match(app, /return m\|\|"Việt Nam"/);
console.log('Market scope: default Việt Nam, per-market search location, no location for multi-country, scope instruction for every engine passed.');
