// Where the save button goes on each site, and which link belongs to it. The button is a copy of the
// site's own neighbour button (same size, spacing, colour and hover), with our icon inside.
// Selectors were read from the live pages on 2026-12-23; every site also has an older or
// language-independent way in, and content.js falls back to a small floating button when none match.
(() => {
  const VIDEO = 'video, [data-testid="videoPlayer"], [data-testid="videoComponent"], [data-press-control]';

  // Instagram draws its bookmark as this polygon, whatever the interface language is.
  const IG_SAVE_SHAPE = 'svg polygon[points^="20 21 12 13.44 4 21"]';
  const IG_SAVE_LABELS = ['Save', 'Remove', 'Kaydet', 'Kaldır'];

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  function absolute(href, base) {
    try {
      const u = new URL(href, base);
      return `${u.origin}${u.pathname}`;
    } catch {
      return null;
    }
  }

  // The smallest box around the site's button that also holds a video. A box that holds a second
  // button of the same kind is already the whole feed, so the post has no video.
  function postWithVideo(anchor, selector, maxLevels = 24) {
    let box = anchor.parentElement;
    for (let i = 0; box && i < maxLevels; i++, box = box.parentElement) {
      if (box.querySelectorAll(selector).length > 1) return null;
      if (box.querySelector(VIDEO)) return box;
    }
    return null;
  }

  const X_NEW = 'button[data-engagement-action="share"]';
  const X_OLD = 'article [data-testid="bookmark"], article [data-testid="removeBookmark"]';
  const X_POST = /^\/[^/]+\/status\/\d+/;

  function xUrl(anchor, box, loc) {
    const own = anchor.closest('[data-href*="/status/"]');
    const ownPath = own && (own.getAttribute('data-href') || '').match(X_POST);
    if (ownPath) return absolute(ownPath[0], loc.origin);
    const here = loc.pathname.match(X_POST);
    // The post a page is about has no link to itself in the current design.
    if (here && anchor.matches(X_NEW)) return absolute(here[0], loc.origin);
    const post = anchor.closest('article') || box;
    const time = post && post.querySelector('a[href*="/status/"] time');
    const link = (time && time.closest('a')) || (post && post.querySelector('a[href*="/status/"]'));
    const path = link && (link.getAttribute('href') || '').match(X_POST);
    if (path) return absolute(path[0], loc.origin);
    return here ? absolute(here[0], loc.origin) : null;
  }

  const x = {
    hosts: ['x.com', 'twitter.com'],
    selector: `${X_NEW}, ${X_OLD}`,
    anchors: (doc) => {
      const fresh = [...doc.querySelectorAll(X_NEW)];
      return fresh.length > 0 ? fresh : [...doc.querySelectorAll(X_OLD)];
    },
    // The older layout wraps every button in its own flex cell.
    template: (anchor) => (anchor.matches(X_NEW) ? anchor : anchor.parentElement),
    url: xUrl,
    fallbackUrl: (video, loc) => {
      const own = video.closest('[data-href*="/status/"]');
      const path = ((own && own.getAttribute('data-href')) || loc.pathname).match(X_POST);
      return path ? absolute(path[0], loc.origin) : null;
    }
  };

  const IG_POST = /\/(?:p|reel|reels|tv)\/[\w-]+/;

  function igUrl(_anchor, box, loc) {
    const time = box && box.querySelector('a[href*="/p/"] time, a[href*="/reel/"] time');
    const own = time && (time.closest('a').getAttribute('href') || '').match(IG_POST);
    if (own && box.closest('article')) return absolute(`${own[0]}/`, loc.origin);
    const here = loc.pathname.match(IG_POST);
    if (here) return absolute(`${here[0]}/`, loc.origin);
    if (own) return absolute(`${own[0]}/`, loc.origin);
    const link = box && box.querySelector('a[href*="/reel/"], a[href*="/p/"]');
    const path = link && (link.getAttribute('href') || '').match(IG_POST);
    return path ? absolute(`${path[0]}/`, loc.origin) : null;
  }

  function igAnchors(doc) {
    const found = new Set();
    const add = (svg) => {
      const button = svg && svg.closest('[role="button"], button');
      if (button) found.add(button);
    };
    for (const shape of doc.querySelectorAll(IG_SAVE_SHAPE)) add(shape.closest('svg'));
    for (const label of IG_SAVE_LABELS) {
      for (const svg of doc.querySelectorAll(`svg[aria-label="${label}"]`)) add(svg);
    }
    return [...found];
  }

  const instagram = {
    hosts: ['instagram.com'],
    selector: IG_SAVE_SHAPE,
    anchors: igAnchors,
    template: (anchor) => anchor,
    // The bookmark sits alone in a block-level cell. Two buttons in it follow the direction of the
    // whole bar: side by side under a post, stacked next to a reel.
    arrange: (anchor) => {
      const cell = anchor.parentElement;
      const bar = cell.parentElement.getBoundingClientRect();
      cell.classList.add('vaultclip-cell');
      cell.classList.toggle('vaultclip-column', bar.height > bar.width);
    },
    url: igUrl,
    fallbackUrl: (_video, loc) => {
      const here = loc.pathname.match(IG_POST) || loc.pathname.match(/^\/stories\/[^/]+\/\d+/);
      return here ? absolute(`${here[0]}/`, loc.origin) : null;
    }
  };

  const TT_SHARE = '[data-e2e="share-icon"], [data-key-interaction="action_share"]';

  function tiktokPost(box) {
    const player = box && box.querySelector('[id^="xgwrapper-"]');
    const id = player && (player.id.match(/(\d{8,})$/) || [])[1];
    const author = box && box.querySelector('a[href^="/@"]');
    const handle = author && ((author.getAttribute('href') || '').match(/^\/(@[^/?#]+)/) || [])[1];
    return id && handle ? { id, handle } : null;
  }

  function tiktokUrl(_anchor, box, loc) {
    const here = loc.pathname.match(/^\/@[^/]+\/video\/\d+/);
    const post = tiktokPost(box);
    if (post) return `${loc.origin}/${post.handle}/video/${post.id}`;
    const link = box && box.querySelector('a[href*="/video/"]');
    const path = link && (link.getAttribute('href') || '').match(/\/@[^/]+\/video\/\d+/);
    if (path) return absolute(path[0], loc.origin);
    return here ? absolute(here[0], loc.origin) : null;
  }

  const tiktok = {
    hosts: ['tiktok.com'],
    selector: TT_SHARE,
    anchors: (doc) => {
      const found = new Set();
      for (const el of doc.querySelectorAll(TT_SHARE)) {
        const button = el.closest('[role="button"], button');
        if (button) found.add(button);
      }
      return [...found].filter((el) => ![...found].some((other) => other !== el && other.contains(el)));
    },
    // Newer pages wrap each action in a cell of its own; copy the cell so the spacing stays right.
    template: (anchor) => {
      const cell = anchor.parentElement;
      return cell && cell.childElementCount === 1 && cell.tagName === 'DIV' ? cell : anchor;
    },
    // The number under the icon becomes the word.
    label: 'strong',
    url: tiktokUrl,
    fallbackUrl: (video, loc) => {
      const here = loc.pathname.match(/^\/@[^/]+\/video\/\d+/);
      let box = video.parentElement;
      for (let i = 0; box && i < 16; i++, box = box.parentElement) {
        const post = tiktokPost(box);
        if (post) return `${loc.origin}/${post.handle}/video/${post.id}`;
      }
      return here ? absolute(here[0], loc.origin) : null;
    }
  };

  const SITES = { x, instagram, tiktok };

  function siteFor(hostname) {
    const host = String(hostname).toLowerCase();
    return Object.values(SITES).find((s) => s.hosts.some((h) => host === h || host.endsWith(`.${h}`))) || null;
  }

  const STRIP = /^(?:id|name|title|href|role|tabindex|type|jsname|jsaction|aria-.*|data-.*)$/;

  /** A copy of the site's button: its classes and inline styles, none of its identity or behaviour. */
  function cloneButton(site, anchor) {
    const source = site.template(anchor);
    const root = source.cloneNode(true);
    const all = [root, ...root.querySelectorAll('*')];
    for (const el of all) {
      for (const attr of [...el.attributes]) if (STRIP.test(attr.name)) el.removeAttribute(attr.name);
    }
    const icon = root.querySelector('svg');
    if (!icon) return null;
    // Numbers, tooltips and hidden words of the copied button.
    const labels = [];
    for (const el of all) {
      if (icon.contains(el) || el.contains(icon) || el === root) continue;
      if (site.label && el.matches(site.label)) labels.push(el);
      else if (!el.closest('svg') && el.childElementCount === 0) el.remove();
    }
    const button = root.matches('button, div[class], span') && !root.querySelector('button') ? root : root.querySelector('button') || root;
    labels[0]?.classList.add('vaultclip-label');
    return { root, button, icon, label: labels[0] || null };
  }

  globalThis.VaultClipSites = { siteFor, postWithVideo, cloneButton, isVisible };
})();
