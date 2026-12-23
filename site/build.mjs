// Writes the pages into site/public, which is what gets hosted: node site/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.mjs';
import { legal } from './src/legal.mjs';
import { home } from './src/page.mjs';
import { strings } from './src/strings.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'public');
const pages = [];
const write = (file, text) => {
  const target = path.join(out, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
};
for (const lang of ['en', 'tr']) {
  const t = strings[lang];
  const base = lang === 'tr' ? 'tr/' : '';
  write(`${base}index.html`, home({ t, lang, config }));
  for (const kind of ['privacy', 'terms']) write(`${base}${kind}/index.html`, legal(kind, { t, lang, config }));
  pages.push(`/${base}`, `/${base}privacy/`, `/${base}terms/`);
}
fs.copyFileSync(path.join(here, 'src', 'site.css'), path.join(out, 'site.css'));
fs.copyFileSync(path.join(here, 'src', 'site.js'), path.join(out, 'site.js'));
const urls = config.origin ? pages.map((p) => `  <url><loc>${config.origin}${p}</loc></url>`).join('\n') : '';
if (config.origin) write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nAllow: /\n${config.origin ? `Sitemap: ${config.origin}/sitemap.xml\n` : ''}`);
const missing = Object.entries({ origin: config.origin, owner: config.owner, email: config.email }).filter(([, v]) => !v).map(([k]) => k);
console.log(`${pages.length} pages written.${missing.length ? ` Not ready to go online, missing in config.mjs: ${missing.join(', ')}` : ''}`);
if (process.argv.includes('--release') && missing.length) process.exit(1);
