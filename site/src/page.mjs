import { CLIPS } from './strings.mjs';

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const icon = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</svg>`;
export const ICONS = {
  reply: icon('<path d="M20.5 11.5a7.5 7.5 0 0 1-7.5 7.5H9l-4.5 2.5V15A7.5 7.5 0 0 1 11 4h2a7.5 7.5 0 0 1 7.5 7.5Z"/>'),
  repost: icon('<path d="M4 8.5 7 5.5l3 3M7 6v8.5a3 3 0 0 0 3 3h3M20 15.5l-3 3-3-3M17 18V9.5a3 3 0 0 0-3-3h-3"/>'),
  like: icon('<path d="M12 20s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7.3 4.2 4.2 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10Z"/>'),
  save: icon('<path d="M12 3v11.200M7.400 10.100l4.600 4.600 4.600-4.600M4.500 15.500v2.900c0 1.200.900 2.100 2.100 2.100h10.800c1.200 0 2.100-.900 2.100-2.100v-2.900"/>'),
  done: icon('<path d="m5 12.500 4.500 4.500L19 7.500"/>'),
  search: icon('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>'),
  pause: icon('<path d="M9 6v12M15 6v12"/>'),
  play: icon('<path d="M8 5.500v13l10.500-6.500Z"/>')
};

const sources = (scene) => `/clips/${scene}`;

export function head({ t, lang, config, path, title = t.title, description = t.description, noindex = false }) {
  const abs = (p) => (config.origin ? config.origin + p : p);
  const twin = { en: path.replace(/^\/tr\//, '/'), tr: path.startsWith('/tr/') ? path : `/tr${path}` };
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ''}<meta name="theme-color" content="#0e2a22">
<link rel="canonical" href="${abs(path)}">
<link rel="alternate" hreflang="en" href="${abs(twin.en)}">
<link rel="alternate" hreflang="tr" href="${abs(twin.tr)}">
<link rel="alternate" hreflang="x-default" href="${abs(twin.en)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${abs(`/og-${lang}.png`)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/schibsted-grotesk-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
</head>`;
}

export function footer({ t, lang, config }) {
  const root = lang === 'tr' ? '/tr/' : '/';
  return `<footer class="foot">
  <img src="/mark-on-dark.svg" alt="VaultClip" width="46" height="40">
  <p>${t.foot.note}</p>
  <nav aria-label="VaultClip">
    <a href="${root}privacy/">${t.foot.privacy}</a>
    <a href="${root}terms/">${t.foot.terms}</a>
    <a href="${config.issues}">${t.foot.problem}</a>
    <a href="${lang === 'tr' ? '/' : '/tr/'}" lang="${lang === 'tr' ? 'en' : 'tr'}" hreflang="${lang === 'tr' ? 'en' : 'tr'}">${t.other}</a>
  </nav>
</footer>`;
}

function tile([scene, w, h], t) {
  const [who, title, said] = t.clips[scene];
  return `<li class="tile" id="clip-${scene}" data-scene="${scene}" data-ratio="${w / h}" style="--r:${(w / h).toFixed(4)}">
      <button type="button" class="media" aria-label="${esc(title)}, ${esc(who)}">
        <video muted loop playsinline preload="none" poster="${sources(scene)}.webp" data-src="${sources(scene)}.mp4" width="${w * 40}" height="${h * 40}" tabindex="-1"></video>
      </button>
      <p class="who">${esc(who)}</p>
      <p class="hit" hidden></p>
      <span hidden class="words">${esc(JSON.stringify([title, who, said]))}</span>
    </li>`;
}

export function home({ t, lang, config }) {
  const root = lang === 'tr' ? '/tr/' : '/';
  const s = t.search;
  const o = t.files.options;
  const files = CLIPS.filter(([scene]) => ['dunes', 'coffee', 'pool', 'sea', 'snow', 'night'].includes(scene)).map(([scene, , , site, date, id]) => {
    const [who, title, , where] = t.clips[scene];
    return { scene, site, who, where, month: date.slice(0, 7), name: `${date}_${title.replace(/[,.]/g, '').replace(/\s+/g, ' ')}_${id}.mp4` };
  });
  return `${head({ t, lang, config, path: root })}
<body>
<a class="skip" href="#main">${t.skip}</a>
<header class="opening">
  <nav class="menu" aria-label="${t.menu}">
    <a class="brand" href="${root}" aria-label="VaultClip"><img src="/mark-on-dark.svg" alt="" width="37" height="32"><span>VaultClip</span></a>
    <a href="#archive">${t.nav.archive}</a>
    <a href="#files">${t.nav.files}</a>
    <a href="#phone">${t.nav.phone}</a>
    <a href="#download">${t.nav.price}</a>
    <a href="${lang === 'tr' ? '/' : '/tr/'}" lang="${lang === 'tr' ? 'en' : 'tr'}" hreflang="${lang === 'tr' ? 'en' : 'tr'}">${t.other}</a>
  </nav>
  <h1>${t.h1}</h1>
  <p class="lead">${t.lead}</p>
  <p class="act"><a class="cta" data-magnet href="${config.windows}">${t.cta}</a></p>
  <div class="slot" id="slot">
    <video id="hero" muted loop playsinline autoplay preload="auto" poster="${sources('sea')}-large.webp" width="720" height="1280" aria-label="${esc(t.clips.sea[1])}"><source src="${sources('sea')}.mp4" type="video/mp4"></video>
    <button type="button" class="hold" id="hero-toggle" data-pause="${esc(t.pause)}" data-play="${esc(t.play)}" aria-label="${esc(t.pause)}">${ICONS.pause}${ICONS.play}</button>
  </div>
</header>
<main id="main">
<section class="archive" id="archive" aria-labelledby="archive-h">
  <div class="archive-head">
    <h2 id="archive-h">${s.h}</h2>
    <p>${s.p}</p>
  </div>
  <form class="find" role="search" id="find">
    <label for="q" class="sr">${s.label}</label>
    ${ICONS.search}
    <input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(s.placeholder)}">
    <output id="count" for="q" data-all="${esc(s.all)}" data-one="${esc(s.found(1))}" data-many="${esc(s.found(0)).replace('0', '#')}" data-none="${esc(s.none)}">${s.all}</output>
  </form>
  <div class="tries">${s.try.map((w) => `<button type="button" data-try="${esc(w)}">${esc(w)}</button>`).join('')}<button type="button" id="clear" hidden>${s.clear}</button></div>
  <ul class="wall" id="wall">
    ${CLIPS.map((clip) => tile(clip, t)).join('\n    ')}
  </ul>
  <p class="note">${s.sample}</p>
</section>

<section class="save" id="save" aria-labelledby="save-h">
  <div class="save-text">
    <h2 id="save-h">${t.save.h}</h2>
    <p>${t.save.p}</p>
  </div>
  <figure class="post">
    <figcaption>${t.save.post}</figcaption>
    <p class="post-by"><img src="${sources('ink')}.webp" alt="" width="44" height="44"><span><strong>${t.save.name}</strong> ${esc(t.clips.pool[0])}, ${t.save.when}</span></p>
    <p class="post-text">${esc(t.clips.pool[1])}</p>
    <img class="post-clip" src="${sources('pool')}.webp" alt="" width="360" height="640" loading="lazy">
    <div class="post-row">
      <span class="like-real" title="${t.save.reply}">${ICONS.reply}12</span>
      <span class="like-real" title="${t.save.repost}">${ICONS.repost}4</span>
      <span class="like-real" title="${t.save.like}">${ICONS.like}86</span>
      <button type="button" id="save-button" data-state="idle" aria-label="${esc(t.save.action)}" data-busy="${esc(t.save.busy)}" data-done="${esc(t.save.done)}" data-again="${esc(t.save.again)}">
        <svg class="ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" pathLength="100"/></svg>${ICONS.save}${ICONS.done}
      </button>
    </div>
    <p class="post-say" id="save-say" role="status">${t.save.hint}</p>
  </figure>
</section>

<section class="files" id="files" aria-labelledby="files-h">
  <h2 id="files-h">${t.files.h}</h2>
  <p>${t.files.p}</p>
  <fieldset class="layouts" id="layouts">
    <legend class="sr">${t.files.label}</legend>
    <span class="pill" aria-hidden="true"></span>
    ${Object.entries(o).map(([key, name], i) => `<label><input type="radio" name="layout" value="${key}"${i === 0 ? ' checked' : ''}><span>${name}</span></label>`).join('\n    ')}
  </fieldset>
  <ol class="tree" id="tree" data-files="${esc(JSON.stringify(files))}" aria-live="polite"></ol>
</section>

<section class="trim" id="trim" aria-labelledby="trim-h">
  <h2 id="trim-h">${t.trim.h}</h2>
  <p class="trim-text">${t.trim.p}</p>
  <video id="cut" muted playsinline preload="metadata" poster="${sources('aurora')}.webp" width="960" height="540" aria-label="${esc(t.clips.aurora[1])}"><source src="${sources('aurora')}-large.mp4" type="video/mp4"></video>
  <div class="strip" id="strip">
    <span class="shade a"></span><span class="shade b"></span><span class="frame"></span><span class="head"></span>
    <input type="range" id="cut-a" min="0" max="6" step="0.1" value="1.2" aria-label="${t.trim.from}">
    <input type="range" id="cut-b" min="0" max="6" step="0.1" value="4.4" aria-label="${t.trim.to}">
  </div>
  <output class="cut-say" id="cut-say" for="cut-a cut-b" data-template="${esc(t.trim.result('{a}', '{b}', '{d}'))}" data-lang="${lang}"></output>
</section>

<section class="follow" id="follow" aria-labelledby="follow-h">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="/app/follow-${lang}-dark.webp">
    <img src="/app/follow-${lang}-light.webp" alt="${esc(t.follow.alt)}" width="1700" height="600" loading="lazy">
  </picture>
  <h2 id="follow-h">${t.follow.h}</h2>
  <p>${t.follow.p}</p>
</section>

<section class="phone" id="phone" aria-labelledby="phone-h">
  <div class="phone-text">
    <h2 id="phone-h">${t.phone.h}</h2>
    <p>${t.phone.p}</p>
    <ul>${t.phone.items.map((item) => `<li>${item}</li>`).join('')}</ul>
  </div>
  <img class="shot one" src="/app/mobile-archive-${lang}-light.webp" alt="${esc(t.phone.alt1)}" width="390" height="844" loading="lazy">
  <img class="shot two" src="/app/mobile-feed-${lang}-dark.webp" alt="${esc(t.phone.alt2)}" width="390" height="844" loading="lazy">
</section>

<section class="leaves" id="privacy" aria-labelledby="privacy-h">
  <h2 id="privacy-h">${t.privacy.h}</h2>
  <dl>${t.privacy.rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
  <p><a href="${root}privacy/">${t.privacy.more}</a></p>
</section>

<section class="get" id="download" aria-labelledby="get-h">
  <h2 id="get-h">${t.get.h}</h2>
  <p class="get-text">${t.get.p}</p>
  <div class="get-act">
    <a class="cta" data-magnet href="${config.windows}">${t.cta}</a>
    ${config.mac ? `<a class="cta" data-magnet href="${config.mac}">${t.get.mac}</a>` : ''}
    <p>${t.get.win}. ${config.mac ? '' : t.get.macSoon} <a href="${config.releases}">${t.get.releases}</a></p>
    ${config.windowsSigned ? '' : `<p>${t.get.warn}</p>`}
  </div>
  <p class="rights">${t.get.rights}</p>
</section>
</main>
${footer({ t, lang, config })}
<script src="/site.js" defer></script>
</body>
</html>
`;
}
