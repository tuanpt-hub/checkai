import { route, ok, allowMethods, readJson } from './util.js';
import { htmlText, pageLinks, orgFacts } from './scan.js';
import { requireUser } from './auth.js';
import { bump } from './usage.js';
import { safeFetch, normalizeTarget, UA } from './safe-fetch.js';
import { AI_BOTS, parseRobots, robotsAllows, analyzeHtml, parseSitemap } from './scan.js';

const BOT_UA = { GPTBot: 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)', 'OAI-SearchBot': 'Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)',
  ClaudeBot: 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)', PerplexityBot: 'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)' };
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const page = r => (r && r.status === 200 && /<html|<body|<head/i.test(r.text || ''));

/** Quét kỹ thuật website: robots.txt cho từng bot AI, phản hồi theo user-agent, sitemap, llms.txt, trang chủ và trang giới thiệu. */
export default route(async (req, res) => {
  allowMethods(req, ['POST']);
  const user = await requireUser(req, res);
  const b = await readJson(req, 10_000);
  const target = normalizeTarget(b.url);
  const legal = String(b.legal || '').slice(0, 200);
  await bump(user.email, 1);
  ok(res, await runScan(target, legal));
});

/** Quét một website (dùng chung cho công cụ nội bộ và AI Health Check công khai). */
export async function runScan(target, legal = '') {
  const at = new Date().toISOString(), deadline=Date.now()+45000;
  const boundedFetch=(url,options={})=>safeFetch(url,{...options,deadline}).catch(()=>({ok:false,status:0,url:String(url),error:'fetch_failed'}));

  const home = await boundedFetch(target.href);
  const finalUrl = home.url, origin = new URL(finalUrl).origin;
  const homeA = page(home) ? analyzeHtml(home.text, finalUrl, { legal }) : null;
  const lastModified = h => (h && h.headers && h.headers.get('last-modified')) || null;

  const [robotsR, llmsR, aboutR, ...wafR] = await Promise.all([
    boundedFetch(origin + '/robots.txt', { accept: 'text/plain,*/*', maxBytes: 500_000 }),
    boundedFetch(origin + '/llms.txt', { accept: 'text/plain,*/*', maxBytes: 200_000 }),
    homeA && homeA.aboutUrl ? boundedFetch(homeA.aboutUrl) : Promise.resolve(null),
    boundedFetch(finalUrl, { userAgent: BROWSER, maxBytes: 64_000 }),
    ...Object.values(BOT_UA).map(ua => boundedFetch(finalUrl, { userAgent: ua, maxBytes: 64_000 })),
  ]);

  const robotsFound = robotsR.status === 200 && !/<html/i.test(robotsR.text || '');
  const parsed = robotsFound ? parseRobots(robotsR.text) : { groups: [], sitemaps: [] };
  const bots = Object.fromEntries(AI_BOTS.map(bt => [bt.name, { ...robotsAllows(parsed, bt.name, new URL(finalUrl).pathname || '/'), kind: bt.kind, owner: bt.owner }]));

  let sitemap = { found: false, urls: 0, latest: null, url: null };
  for (const sm of [...parsed.sitemaps.slice(0, 2), origin + '/sitemap.xml', origin + '/sitemap_index.xml']) {
    let r; try { r = await boundedFetch(sm, { accept: 'application/xml,text/xml,*/*', maxBytes: 3_000_000 }); } catch { continue; }
    if (r.status !== 200 || !/<(urlset|sitemapindex)\b/i.test(r.text || '')) continue;
    const p = parseSitemap(r.text);
    if (p.index && p.children[0]) {
      let urls = 0, latest = p.latest;
      for (const child of p.children.slice(0, 3)) {
        try { const c = await boundedFetch(child, { accept: 'application/xml,text/xml,*/*', maxBytes: 3_000_000 }); if (c.status === 200) { const q = parseSitemap(c.text); urls += q.urls; if (q.latest && (!latest || q.latest > latest)) latest = q.latest; } } catch { /* bỏ qua */ }
      }
      sitemap = { found: true, url: r.url, urls, latest, index: true, children: p.children.length };
    } else sitemap = { found: true, url: r.url, urls: p.urls, latest: p.latest };
    break;
  }
  const aboutA = page(aboutR) ? analyzeHtml(aboutR.text, aboutR.url, { legal }) : null;
  const pack = (r, a) => a ? { url: r.url, status: r.status, ms: r.ms, bytes: r.bytes, xRobots: (r.headers && r.headers.get('x-robots-tag')) || '', ...a, dates: { ...a.dates, lastModified: lastModified(r) } } : (r ? { url: r.url, status: r.status, error: r.error || null } : null);

  return {
    at, url: target.href, finalUrl, origin, https: finalUrl.startsWith('https://'), userAgent: UA,
    home: pack(home, homeA), about: aboutR ? pack(aboutR, aboutA) : null,
    robots: { found: robotsFound, status: robotsR.status, sitemaps: parsed.sitemaps.slice(0, 10), bots },
    wafTest: { base: wafR[0].status, bots: Object.fromEntries(Object.keys(BOT_UA).map((k, i) => [k, wafR[i + 1].status])) },
    sitemap, llms: { found: llmsR.status === 200 && !/<html/i.test(llmsR.text || '') && (llmsR.text || '').trim().length > 20, status: llmsR.status },
  };
}

/* Đọc website để AI gợi ý hồ sơ thương hiệu: trang chủ + tối đa 4 trang quan trọng (giới thiệu, dịch vụ, đội ngũ, liên hệ). */
const PAGE_KINDS = [
  ['gioi_thieu', /(gioi-?thieu|ve-?chung-?toi|about|cau-?chuyen|our-?story|company)/i, /(giới thiệu|về chúng tôi|about|câu chuyện)/i],
  ['dich_vu', /(dich-?vu|san-?pham|giai-?phap|services?|products?|solutions?)/i, /(dịch vụ|sản phẩm|giải pháp|services?|products?|solutions?)/i],
  ['doi_ngu', /(doi-?ngu|lanh-?dao|ban-?lanh-?dao|ban-?dieu-?hanh|team|leadership|management)/i, /(đội ngũ|lãnh đạo|ban điều hành|team|leadership)/i],
  ['lien_he', /(lien-?he|contact)/i, /(liên hệ|contact)/i],
];
export const read = route(async (req, res) => {
  allowMethods(req, ['POST']);
  const user = await requireUser(req, res);
  const b = await readJson(req, 10_000);
  const target = normalizeTarget(b.url);
  await bump(user.email, 1);
  const home = await safeFetch(target.href, { userAgent: BROWSER });
  if (!page(home)) { ok(res, { url: target.href, ok: false, status: home.status, pages: [] }); return; }
  const finalUrl = home.url, a = analyzeHtml(home.text, finalUrl, {}), links = pageLinks(home.text, finalUrl);
  const pick = [];
  for (const [kind, urlRe, textRe] of PAGE_KINDS) {
    const l = links.find((x) => x.url !== finalUrl && !pick.some((p) => p.url === x.url) && (urlRe.test(new URL(x.url).pathname) || textRe.test(x.text)));
    if (l) pick.push({ kind, url: l.url });
  }
  const more = await Promise.all(pick.map(async (p) => { try { const r = await safeFetch(p.url, { userAgent: BROWSER }); return page(r) ? { ...p, url: r.url, html: r.text } : null; } catch { return null; } }));
  const one = (kind, url, html, max) => { const x = analyzeHtml(html, url, {}); return { kind, url, title: x.title, description: x.description, h1: x.h1, text: htmlText(html, max) }; };
  const facts = orgFacts(home.text);
  ok(res, { url: target.href, finalUrl, ok: true, org: facts.length ? facts : null, social: a.social && a.social.length ? a.social : null,
    pages: [one('trang_chu', finalUrl, home.text, 9000), ...more.filter(Boolean).map((p) => one(p.kind, p.url, p.html, 7000))] });
});
