#!/usr/bin/env node
/**
 * Post-export step for the website (run by `npm run build:web`):
 *  - writes robots.txt and sitemap.xml into the export folder,
 *  - checks every indexable page has the SEO basics (title, description, h1, lang, robots,
 *    canonical when EXPO_PUBLIC_SITE_URL is set) and fails the build if not.
 * Usage: node scripts/web-seo.js [distDir]
 */
const fs = require('fs');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const site = (process.env.EXPO_PUBLIC_SITE_URL || '').replace(/\/+$/, '');
/** Pages that never go into search results. */
const PRIVATE = new Set(['/table', '/+not-found', '/_sitemap']);

function htmlPages(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '_expo' || e.name === 'assets') continue;
    const rel = `${base}/${e.name}`;
    if (e.isDirectory()) out.push(...htmlPages(path.join(dir, e.name), rel));
    else if (e.name.endsWith('.html')) out.push({ file: path.join(dir, e.name), route: rel.replace(/\/index\.html$/, '/').replace(/\.html$/, '') || '/' });
  }
  return out;
}

const pages = htmlPages(dist).map((p) => ({ ...p, route: p.route === '' ? '/' : p.route }));
const problems = [];
const indexed = [];
for (const p of pages) {
  const html = fs.readFileSync(p.file, 'utf8');
  const route = p.route.length > 1 ? p.route.replace(/\/$/, '') : '/';
  const noindex = /<meta[^>]+name="robots"[^>]+content="[^"]*noindex/.test(html);
  if (PRIVATE.has(route)) {
    if (route === '/table' && !noindex) problems.push(`${route}: should be noindex`);
    continue;
  }
  const need = {
    'lang attribute': /<html[^>]+lang="[a-z]{2}/.test(html),
    '<title>': /<title>[^<]{10,}<\/title>/.test(html),
    'meta description': /<meta[^>]+name="description"[^>]+content="[^"]{50,}"/.test(html),
    'og:image': /property="og:image"/.test(html),
    h1: /role="heading"[^>]*aria-level="1"|aria-level="1"[^>]*role="heading"|<h1/.test(html),
    'viewport': /name="viewport"/.test(html),
  };
  if (site) need.canonical = new RegExp(`<link[^>]+rel="canonical"[^>]+href="${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(html);
  for (const [k, ok] of Object.entries(need)) if (!ok) problems.push(`${route}: missing ${k}`);
  if (noindex) problems.push(`${route}: unexpectedly noindex`);
  indexed.push(route);
}

const robots = ['User-agent: *', 'Allow: /', 'Disallow: /table', 'Disallow: /_sitemap', ...(site ? ['', `Sitemap: ${site}/sitemap.xml`] : [])].join('\n') + '\n';
fs.writeFileSync(path.join(dist, 'robots.txt'), robots);
if (site) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = indexed
    .sort()
    .map((r) => `  <url><loc>${site}${r === '/' ? '/' : r}</loc><lastmod>${today}</lastmod><priority>${r === '/' ? '1.0' : r === '/privacy' ? '0.3' : '0.8'}</priority></url>`)
    .join('\n');
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
} else {
  console.warn('web-seo: EXPO_PUBLIC_SITE_URL is not set — no sitemap.xml and no canonical URLs. Set it for the production website.');
}

console.log(`web-seo: ${indexed.length} indexable pages${site ? `, sitemap for ${site}` : ''}`);
if (problems.length) {
  console.error('web-seo: problems found:\n  ' + problems.join('\n  '));
  process.exit(1);
}
