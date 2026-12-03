#!/usr/bin/env node
/**
 * Pre-renders one real, crawlable HTML page per scheme (/s/<id>.html) plus
 * sitemap.xml and robots.txt, so Google can index each scholarship on its
 * own URL — something a hash-routed single-page app can't do by itself.
 *
 * Usage:
 *   node scripts/generate-seo-pages.js https://your-api.onrender.com/api https://your-site.netlify.app
 *
 * Run it after deploying/updating schemes (or set it as Netlify's build
 * command: `node scripts/generate-seo-pages.js $API_BASE $SITE_URL` with those
 * two set as Netlify environment variables). Each generated page contains the
 * full scheme details as plain HTML and a button that opens the live app.
 */
const fs = require('fs');
const path = require('path');

const API = (process.argv[2] || process.env.API_BASE || '').replace(/\/$/, '');
const SITE = (process.argv[3] || process.env.SITE_URL || '').replace(/\/$/, '');
if (!API || !SITE) { console.error('Usage: node scripts/generate-seo-pages.js <API_BASE_URL> <SITE_URL>'); process.exit(1); }

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const root = path.join(__dirname, '..');
const outDir = path.join(root, 's');

function page(s) {
  const title = `${s.name} — eligibility, documents & how to apply | SahayaSetu`;
  const desc = (s.description || '').slice(0, 155);
  const url = `${SITE}/s/${s.id}.html`;
  const list = a => (a && a.length ? a.join(', ') : null);
  const facts = [
    ['Provider', s.provider], ['Category', s.theme], ['Run by', s.level], ['Benefit', s.amountLabel], ['Deadline', s.deadline || 'Check the official website'],
    ['Education level', list(s.educationLevels) || 'Any'], ['States', list(s.states) || 'All India'],
    ['Categories', list(s.categories)], ['Maximum family income', s.maxIncome != null ? '₹' + Number(s.maxIncome).toLocaleString('en-IN') : null],
    ['Minimum marks', [s.minPercentage != null ? s.minPercentage + '%' : '', s.minCGPA != null ? s.minCGPA + ' CGPA' : ''].filter(Boolean).join(' or ') || null],
  ].filter(f => f[1]);
  const ld = { '@context': 'https://schema.org', '@type': 'WebPage', name: s.name, description: s.description, url, dateModified: s.lastVerified, isBasedOn: s.officialUrl, publisher: { '@type': 'Organization', name: 'SahayaSetu' } };
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="article"><meta property="og:url" content="${esc(url)}">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:760px;margin:0 auto;padding:24px 18px;line-height:1.6;color:#132339}
h1{font-size:1.7rem;line-height:1.2}dt{font-weight:700;margin-top:10px}dd{margin:0}a.btn{display:inline-block;background:#22406B;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600;margin:6px 8px 6px 0}
a.alt{background:#C6821E;color:#2b1c02}.note{background:#FBF0DE;padding:12px 16px;border-radius:10px;font-size:.9rem}</style></head>
<body>
<p><a href="${esc(SITE)}/">SahayaSetu</a> › <a href="${esc(SITE)}/#/explore">Schemes</a></p>
<h1>${esc(s.name)}</h1>
<p>${esc(s.description)}</p>
<h2>Benefits</h2><p>${esc(s.benefits)}</p>
<h2>Key facts</h2><dl>${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
<h2>Documents required</h2><ul>${(s.documents || []).map(d => `<li><strong>${esc(d)}</strong></li>`).join('') || '<li>See the official website.</li>'}</ul>
<h2>How to apply</h2><p>${esc(s.applicationProcess || 'See the official website.')}</p>
${s.renewalInfo ? `<h2>Renewal</h2><p>${esc(s.renewalInfo)}</p>` : ''}
<p><a class="btn alt" href="${esc(SITE)}/#/scheme/${esc(s.id)}">Check if I'm eligible</a><a class="btn" href="${esc(s.officialUrl)}" rel="noopener">Official website</a></p>
<p class="note">Last verified: ${esc(s.lastVerified || 'unknown')}. Amounts, income limits and deadlines change every cycle — always confirm on the official website before applying.</p>
</body></html>`;
}

(async () => {
  const res = await fetch(`${API}/schemes`);
  if (!res.ok) throw new Error(`API returned HTTP ${res.status}`);
  const { schemes } = await res.json();
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  schemes.forEach(s => fs.writeFileSync(path.join(outDir, `${s.id}.html`), page(s)));

  const today = new Date().toISOString().slice(0, 10);
  const urls = [`${SITE}/`, ...schemes.map(s => `${SITE}/s/${s.id}.html`)];
  fs.writeFileSync(path.join(root, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${esc(u)}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(path.join(root, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
  console.log(`✔ Generated ${schemes.length} scheme pages in /s, plus sitemap.xml and robots.txt`);
})().catch(e => { console.error('Failed:', e.message); process.exit(1); });
