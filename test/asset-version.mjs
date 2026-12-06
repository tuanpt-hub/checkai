import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PAGES, versioned } from '../scripts/asset-version.mjs';

// Mỗi CSS/JS cục bộ trên trang công khai phải mang ?v=<hash nội dung hiện tại>; nếu không, khách có thể thấy bản cũ tới 1 ngày.
for (const p of PAGES) {
  const html = fs.readFileSync(p, 'utf8');
  assert.equal(html, versioned(html), `${p}: phiên bản CSS/JS chưa khớp nội dung. Chạy: npm run assets:version`);
  for (const m of html.matchAll(/\s(?:href|src)="(\/(?!api\/|vendor\/)[\w./-]+\.(?:css|js))(\?v=[0-9a-f]{10})?"/g)) assert.ok(m[2], `${p}: ${m[1]} thiếu ?v=`);
}
console.log('Asset versions: every local CSS/JS on public pages carries the current content hash.');
