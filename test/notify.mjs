import assert from 'node:assert/strict';
import http from 'node:http';

// Gửi email: Brevo (api-key, sender/to/htmlContent) và Resend (Bearer, from/to/html/text); tự nhận khóa Brevo "xkeysib-".
const got = [];
let outage = false;
const srv = http.createServer((req, res) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => {
  got.push({ path: req.url, headers: req.headers, body: JSON.parse(d || '{}') });
  const brevoOk = req.url === '/brevo' && req.headers['api-key'] === 'xkeysib-test';
  const resendOk = req.url === '/resend' && req.headers.authorization === 'Bearer re_test';
  if (req.url.startsWith('/tg/')) { const b = JSON.parse(d || '{}'); const bad = b.reply_markup && b.reply_markup.inline_keyboard.flat().some((x) => /rejectme/.test(x.url)); res.writeHead(bad ? 400 : 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(bad ? { ok: false, description: 'BUTTON_URL_INVALID' } : { ok: true })); return; }
  if (outage) { res.writeHead(503, {'Content-Type':'application/json'}); res.end(JSON.stringify({message:'fixture outage'})); return; }
  res.writeHead(brevoOk ? 201 : resendOk ? 200 : 401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(brevoOk ? { messageId: '<m1@brevo>' } : resendOk ? { id: 'r1' } : { message: 'Key not found' }));
}); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
Object.assign(process.env, { BREVO_API_URL: base + '/brevo', RESEND_API_URL: base + '/resend', MAIL_FROM: 'brand.ai.vn <no-reply@brand.ai.vn>', MAIL_REPLY_TO: 'sales@netspace.vn' });
delete process.env.BREVO_API_KEY; delete process.env.RESEND_API_KEY;
const { email, mailProvider, parseFrom, mailBody, telegram, customerRows, shortSite } = await import('../api/_lib/notify.js');
const body = mailBody('Xác nhận AI Health Check', ['Chào anh'], { href: 'https://brand.ai.vn/kiem-tra#v=abc', label: 'Bắt đầu' });
try {
  assert.deepEqual(parseFrom('brand.ai.vn <no-reply@brand.ai.vn>'), { name: 'brand.ai.vn', email: 'no-reply@brand.ai.vn' });
  assert.deepEqual(parseFrom('"NetSpace" <a@b.vn>'), { name: 'NetSpace', email: 'a@b.vn' });
  assert.deepEqual(parseFrom('a@b.vn'), { email: 'a@b.vn' });
  assert.equal(mailProvider(), null); assert.equal((await email({ to: 'k@x.vn', subject: 's', ...body })).sent, false);
  // Brevo qua BREVO_API_KEY
  process.env.BREVO_API_KEY = 'xkeysib-test';
  const r1 = await email({ to: 'khach@congty.vn', subject: 'Xác nhận', ...body });
  assert.equal(r1.sent, true); assert.equal(r1.provider, 'brevo');
  const b = got.at(-1); assert.equal(b.path, '/brevo'); assert.equal(b.headers['api-key'], 'xkeysib-test');
  assert.deepEqual(b.body.sender, { name: 'brand.ai.vn', email: 'no-reply@brand.ai.vn' }); assert.deepEqual(b.body.to, [{ email: 'khach@congty.vn' }]);
  assert.match(b.body.htmlContent, /kiem-tra#v=abc/); assert.equal(b.body.textContent, undefined, 'only one body type'); assert.deepEqual(b.body.replyTo, { email: 'sales@netspace.vn' });
  // Khóa Brevo lỡ đặt vào RESEND_API_KEY vẫn chạy qua Brevo
  delete process.env.BREVO_API_KEY; process.env.RESEND_API_KEY = 'xkeysib-test';
  assert.equal(mailProvider().name, 'brevo'); assert.equal((await email({ to: 'a@x.vn', subject: 's', ...body })).sent, true); assert.equal(got.at(-1).path, '/brevo');
  // Resend thật
  process.env.RESEND_API_KEY = 're_test';
  const r2 = await email({ to: ['a@x.vn', 'b@x.vn'], subject: 's', ...body }); assert.equal(r2.provider, 'resend'); assert.equal(r2.sent, true);
  assert.deepEqual(got.at(-1).body.to, ['a@x.vn', 'b@x.vn']); assert.equal(got.at(-1).body.reply_to, 'sales@netspace.vn');
  // Provider outage and subsequent recovery; all requests remain local.
  outage = true;
  const down = await email({ to: 'fixture@example.invalid', subject: 'Outage test', ...body });
  assert.equal(down.sent, false);
  outage = false;
  const recovered = await email({ to: 'fixture@example.invalid', subject: 'Recovery test', ...body });
  assert.equal(recovered.sent, true);
  // Khóa sai: không ném lỗi, báo chưa gửi
  process.env.BREVO_API_KEY = 'xkeysib-sai'; const bad = await email({ to: 'a@x.vn', subject: 's', ...body }); assert.equal(bad.sent, false);
  console.log('Email: Brevo, Resend, key auto-detection and failure handling passed.');
  // Telegram: nút bấm 2 cái một hàng, bỏ nút có đường dẫn không hợp lệ; Telegram từ chối nút thì gửi lại kèm đường dẫn trong nội dung
  Object.assign(process.env, { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '-1', TELEGRAM_API_BASE: base + '/tg' });
  const t1 = await telegram('<b>x</b>', [{ text: 'A', url: 'https://a.vn' }, { text: 'B', url: 'https://b.vn' }, { text: 'C', url: 'https://c.vn' }, { text: 'Lỗi', url: 'javascript:alert(1)' }, { text: 'Rỗng', url: '' }]);
  assert.equal(t1.sent, true); assert.deepEqual(got.at(-1).body.reply_markup.inline_keyboard.map((r) => r.map((b) => b.text)), [['A', 'B'], ['C']]);
  const n0 = got.length, t2 = await telegram('<b>y</b>', [{ text: 'Web', url: 'https://rejectme.vn' }]);
  assert.equal(t2.sent, true); assert.equal(got.length, n0 + 2, 'gửi lại một lần'); assert.ok(!got.at(-1).body.reply_markup); assert.match(got.at(-1).body.text, /<a href="https:\/\/rejectme\.vn">Web<\/a>/);
  const t3 = await telegram('<b>z</b>'); assert.equal(t3.sent, true); assert.ok(!got.at(-1).body.reply_markup, 'không có nút thì không gửi reply_markup');
  assert.deepEqual(customerRows({ name: 'Lan', title: 'CMO', website: 'https://www.abc.vn/' }).map((r) => r.value), ['Lan – CMO', '—', 'abc.vn', '—', '—']);
  assert.equal(shortSite('http://shop.abc.vn/vi/'), 'shop.abc.vn/vi');
  console.log('Telegram: inline buttons, invalid URL filtering, button-rejection fallback and customer block passed.');
} finally { srv.close(); }
