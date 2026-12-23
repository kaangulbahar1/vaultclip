// The save button on X, Instagram and TikTok. sites.js knows where it goes, host.js how to reach the
// app, poll.js how to follow a download. This file keeps the buttons and their states.
(() => {
  const { siteFor, postWithVideo, cloneButton, isVisible } = globalThis.VaultClipSites;
  const { POLL_MS, nextStep } = globalThis.VaultClipPoll;
  const host = globalThis.VaultClipHost;
  const msg = host.msg;
  const site = siteFor(window.location.hostname);
  if (!site || window.top !== window) return;

  // A big video with no known button next to it gets a small floating one after this long.
  const FALLBACK_AFTER_MS = 2500;
  const FALLBACK_MIN_WIDTH = 240;

  /** What is known about a link, shared by every button that points at it. */
  const links = new Map(); // url -> { state, key, subs, reason, itemId, jobId }
  /** The site's own button -> our entry. */
  const mounted = new Map(); // anchor -> { root, button, icon, label, url }
  const floating = new Map(); // video -> entry
  const firstSeen = new WeakMap(); // video -> time

  // ---- icons -------------------------------------------------------------------------------

  const SVG = 'http://www.w3.org/2000/svg';
  const ICONS = {
    save: '<path d="M12 3v11.2M7.4 10.1l4.6 4.6 4.6-4.6M4.5 15.5v2.9c0 1.2.9 2.1 2.1 2.1h10.8c1.2 0 2.1-.9 2.1-2.1v-2.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    // The VaultClip mark: a clip dropping into the V.
    saved:
      '<g transform="translate(-.6 -.75) scale(.252)" fill="currentColor" stroke="currentColor" stroke-linejoin="round"><path d="M10.4 17.5h11.68L50 64.41 77.92 17.5H89.6L50 84.03Z" stroke-width="5"/><path d="M36.28 18h27.44L50 41.05Z" stroke-width="6"/></g>',
    problem:
      '<path d="M12 7.2v5.6M12 16.4v.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/>'
  };
  const ring = (pct) =>
    `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2.4"/>` +
    `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 12 12)"/>`;

  function drawIcon(svg, state, pct) {
    let inner = ICONS.save;
    if (state === 'saved') inner = ICONS.saved;
    else if (state === 'problem') inner = ICONS.problem;
    else if (state === 'busy') inner = ring(pct > 0 ? Math.max(6, Math.min(100, pct)) : 28);
    const doc = new DOMParser().parseFromString(`<svg xmlns="${SVG}" viewBox="0 0 24 24"><g>${inner}</g></svg>`, 'image/svg+xml');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.replaceChildren(document.importNode(doc.documentElement.firstChild, true));
  }

  // ---- one link's state --------------------------------------------------------------------

  const entriesOf = (url) => [...mounted.values(), ...floating.values()].filter((e) => e.url === url);

  function known(url) {
    let info = links.get(url);
    if (!info) {
      info = { state: 'idle', key: 'save', subs: null, reason: '', itemId: null, jobId: null };
      links.set(url, info);
    }
    return info;
  }

  /** state: idle, busy, saved, problem (data-state on the button; tests and styles read it). */
  function setLink(url, state, key, extra = {}) {
    const info = known(url);
    Object.assign(info, { state, key, subs: null, reason: '', pct: 0 }, extra);
    for (const entry of entriesOf(url)) paint(entry);
  }

  function paint(entry) {
    const info = entry.url ? known(entry.url) : { state: 'idle', key: 'save' };
    const word = msg(info.key, info.subs || undefined);
    const spoken = info.state === 'idle' ? msg('saveTitle') : info.state === 'saved' ? msg('savedTitle') : word;
    entry.root.dataset.state = info.state;
    entry.root.dataset.key = info.key;
    if (entry.drawn !== `${info.state}:${info.pct || 0}`) {
      entry.drawn = `${info.state}:${info.pct || 0}`;
      entry.icon.classList.toggle('vaultclip-spin', info.state === 'busy' && !info.pct);
      drawIcon(entry.icon, info.state, info.pct || 0);
    }
    if (entry.label && entry.label.textContent !== word) entry.label.textContent = word;
    entry.button.setAttribute('aria-label', info.reason ? `${spoken}: ${info.reason}` : spoken);
    entry.button.title = info.reason || spoken;
  }

  async function lookUp(url) {
    const info = known(url);
    if (info.checked) return;
    info.checked = true;
    const res = await host.check(url);
    if (!res || !res.ok) {
      info.checked = false;
      return;
    }
    if (res.data?.exists && info.state === 'idle') setLink(url, 'saved', 'saved', { itemId: res.data.itemId || null });
  }

  // Follows the job until it ends (rules in poll.js). The library is asked when the job has left the
  // app's recent list (removed, or the app restarted).
  function follow(url, jobId) {
    const startedAt = Date.now();
    let busy = false;
    const timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const res = await host.status();
        const jobs = res && res.ok && res.data?.jobs ? res.data.jobs : null;
        const job = jobs ? jobs.find((j) => j.id === jobId) : undefined;
        const step = nextStep(job, Date.now() - startedAt);
        const end = (...args) => {
          clearInterval(timer);
          known(url).jobId = null;
          setLink(url, ...args);
        };
        if (step.state === 'timeout') end('problem', 'openApp', { reason: msg('stillWorkingTitle') });
        else if (step.state === 'missing') {
          if (!jobs) return;
          const check = await host.check(url);
          if (check?.ok && check.data?.exists) end('saved', 'saved', { itemId: check.data.itemId || null });
        } else if (step.state === 'saved') end('saved', 'saved', { itemId: job.itemId || null });
        else if (step.state === 'cancelled') end('idle', 'save');
        else if (step.state === 'failed') {
          end('problem', 'failed', { reason: job.error || msg('downloadFailedTitle') });
          showReason(url);
        } else if (step.state === 'progress') {
          setLink(url, 'busy', 'progress', { subs: [String(Math.round(job.progress ?? 0))], pct: Math.round(job.progress ?? 0), jobId });
        } else if (step.state === 'organizing') setLink(url, 'busy', 'organizing', { pct: 100, jobId });
      } finally {
        busy = false;
      }
    }, POLL_MS);
  }

  async function press(entry) {
    const url = entry.getUrl();
    if (url !== entry.url) {
      entry.url = url;
      paint(entry);
    }
    if (!url) {
      showBubble(entry, msg('noUrl'));
      return;
    }
    const info = known(url);
    if (info.state === 'busy') return;
    if (info.state === 'saved' && info.itemId) {
      if ((await host.open(info.itemId))?.ok) return;
      const check = await host.check(url);
      if (!check?.ok) {
        showBubble(entry, msg('openAppTitle'));
        return;
      }
      // It was taken out of the archive since: the button saves again.
      setLink(url, ...(check.data?.exists ? ['saved', 'saved', { itemId: check.data.itemId || null }] : ['idle', 'save']));
      return;
    }
    setLink(url, 'busy', 'queueing');
    const res = await host.save(url);
    const job = res?.ok ? res.data?.job : null;
    if (job && (job.status === 'duplicate' || job.status === 'completed')) {
      setLink(url, 'saved', 'saved', { itemId: job.itemId || null });
    } else if (job?.id) {
      setLink(url, 'busy', 'queuedWaiting', { jobId: job.id });
      follow(url, job.id);
    } else {
      // rejected: the app answered but refused the link; its reason is already in the right language.
      const reason = res?.error || msg('openAppTitle');
      setLink(url, 'problem', res?.rejected ? 'cantSave' : 'openApp', { reason });
      showReason(url);
    }
  }

  // ---- the reason bubble ---------------------------------------------------------------------

  let bubble = null;
  let bubbleTimer = 0;
  function layer() {
    let el = document.getElementById('vaultclip-layer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'vaultclip-layer';
      document.body.appendChild(el);
    }
    return el;
  }

  function hideBubble() {
    clearTimeout(bubbleTimer);
    bubble?.remove();
    bubble = null;
  }

  function showBubble(entry, text) {
    hideBubble();
    bubble = document.createElement('div');
    bubble.className = 'vaultclip-bubble';
    bubble.setAttribute('role', 'status');
    bubble.textContent = text;
    layer().appendChild(bubble);
    const at = entry.root.getBoundingClientRect();
    const own = bubble.getBoundingClientRect();
    const left = Math.min(Math.max(at.left + at.width / 2 - own.width / 2, 8), window.innerWidth - own.width - 8);
    const above = at.top - own.height - 8;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${above > 8 ? above : at.bottom + 8}px`;
    bubbleTimer = setTimeout(hideBubble, 6000);
  }

  function showReason(url) {
    const entry = entriesOf(url).find((e) => isVisible(e.root));
    const reason = known(url).reason;
    if (entry && reason) showBubble(entry, reason);
  }

  // ---- buttons -------------------------------------------------------------------------------

  // The site must not see our clicks: a click on a post opens it, a click in a player pauses it.
  const QUIET = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart', 'touchend', 'dblclick', 'keyup'];

  function arm(entry) {
    const { root, button } = entry;
    root.classList.add('vaultclip-save');
    button.setAttribute('role', 'button');
    button.setAttribute('tabindex', '0');
    if (button.tagName === 'BUTTON') button.type = 'button';
    for (const type of QUIET) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    root.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      // Only a person can start a save, not a script on the page.
      if (e.isTrusted) void press(entry);
    });
    root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (!e.isTrusted || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      void press(entry);
    });
  }

  function setUrl(entry, url) {
    if (entry.url === url) return;
    entry.url = url;
    paint(entry);
    if (url && known(url).state === 'idle') void lookUp(url);
  }

  function mount(anchor, box) {
    const copy = cloneButton(site, anchor);
    if (!copy) return;
    const entry = { ...copy, url: null, drawn: '', getUrl: () => site.url(anchor, box, window.location) };
    arm(entry);
    paint(entry);
    const place = site.template(anchor);
    place.parentElement.insertBefore(copy.root, place);
    site.arrange?.(anchor);
    mounted.set(anchor, entry);
    setUrl(entry, entry.getUrl());
  }

  function mountFloating(video) {
    const root = document.createElement('button');
    root.className = 'vaultclip-float';
    const icon = document.createElementNS(SVG, 'svg');
    const label = document.createElement('span');
    root.append(icon, label);
    const entry = { root, button: root, icon, label, url: null, drawn: '', getUrl: () => site.fallbackUrl(video, window.location) };
    arm(entry);
    paint(entry);
    layer().appendChild(root);
    floating.set(video, entry);
    setUrl(entry, entry.getUrl());
  }

  function placeFloating() {
    for (const [video, entry] of floating) {
      const r = video.getBoundingClientRect();
      const gone = !video.isConnected || !entry.root.isConnected;
      if (gone) {
        entry.root.remove();
        floating.delete(video);
        continue;
      }
      const shown = r.width >= FALLBACK_MIN_WIDTH && r.bottom > 60 && r.top < window.innerHeight - 40 && r.right > 80 && r.left < window.innerWidth - 80;
      entry.root.style.display = shown ? '' : 'none';
      if (!shown) continue;
      const left = Math.min(r.right, window.innerWidth) - entry.root.offsetWidth - 12;
      entry.root.style.transform = `translate(${Math.max(left, 4)}px, ${Math.max(r.top, 0) + 12}px)`;
    }
  }

  function scan() {
    const covered = new Set();
    const anchors = site.anchors(document).filter((a) => !a.closest('.vaultclip-save'));
    for (const anchor of anchors) {
      const entry = mounted.get(anchor);
      if (entry && entry.root.isConnected && entry.root.parentElement === site.template(anchor).parentElement) {
        // Lists reuse their rows: the same button can belong to another post now.
        setUrl(entry, entry.getUrl());
        const box = postWithVideo(anchor, site.selector);
        if (box) for (const v of box.querySelectorAll('video')) covered.add(v);
        continue;
      }
      entry?.root.remove();
      mounted.delete(anchor);
      const box = postWithVideo(anchor, site.selector);
      if (!box) continue;
      for (const v of box.querySelectorAll('video')) covered.add(v);
      mount(anchor, box);
    }
    for (const [anchor, entry] of mounted) {
      if (anchor.isConnected) continue;
      entry.root.remove();
      mounted.delete(anchor);
    }

    const now = Date.now();
    for (const video of document.querySelectorAll('video')) {
      if (covered.has(video) || video.closest('a')) {
        floating.get(video)?.root.remove();
        floating.delete(video);
        continue;
      }
      if (floating.has(video)) {
        const entry = floating.get(video);
        setUrl(entry, entry.getUrl());
        continue;
      }
      if (video.getBoundingClientRect().width < FALLBACK_MIN_WIDTH) continue;
      if (!firstSeen.has(video)) firstSeen.set(video, now);
      if (now - firstSeen.get(video) >= FALLBACK_AFTER_MS && site.fallbackUrl(video, window.location)) mountFloating(video);
    }
    placeFloating();
  }

  let queued = false;
  function scanSoon() {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      scan();
    }, 150);
  }

  window.addEventListener('scroll', () => floating.size > 0 && placeFloating(), { capture: true, passive: true });
  window.addEventListener('scroll', hideBubble, { capture: true, passive: true });
  window.addEventListener('resize', scanSoon);
  new MutationObserver((records) => {
    // Our own icon updates are not a reason to look at the page again.
    if (records.some((r) => !(r.target instanceof Element && r.target.closest('.vaultclip-save, #vaultclip-layer')))) scanSoon();
  }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(scanSoon, 1500);
  scan();
})();
