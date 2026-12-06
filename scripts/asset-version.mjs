#!/usr/bin/env node
/**
 * Gắn phiên bản theo nội dung cho CSS/JS của các trang công khai (public/site/*.html):
 *   href="/site/site.css"  →  href="/site/site.css?v=<10 ký tự sha256>"
 * Trình duyệt giữ CSS/JS cũ tới 1 ngày (stale-while-revalidate), nên khi tệp đổi thì đường dẫn phải đổi
 * để khách thấy bản mới ngay sau khi deploy. Chạy: npm run assets:version (test/asset-version.mjs kiểm tra).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
export const PAGES = fs.readdirSync(path.join(pub, 'site')).filter((f) => f.endsWith('.html')).map((f) => path.join(pub, 'site', f));
// Tệp CSS/JS cục bộ (không phải /api, /vendor) được trang tham chiếu
const REF = /(\s(?:href|src)=")(\/(?!api\/|vendor\/)[\w./-]+\.(?:css|js))(?:\?v=[0-9a-f]*)?(")/g;

export const hashOf = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(pub, rel))).digest('hex').slice(0, 10);

/** Trả nội dung trang với mọi tham chiếu đã gắn ?v=<hash> đúng với tệp hiện tại. */
export function versioned(html) {
  return html.replace(REF, (m, a, url, z) => fs.existsSync(path.join(pub, url)) ? `${a}${url}?v=${hashOf(url)}${z}` : m);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let changed = 0;
  for (const p of PAGES) {
    const before = fs.readFileSync(p, 'utf8'), after = versioned(before);
    if (after !== before) { fs.writeFileSync(p, after); changed++; console.log('cập nhật', path.relative(root, p)); }
  }
  console.log(changed ? `Đã gắn phiên bản cho ${changed} trang.` : 'Phiên bản CSS/JS đã đúng.');
}
