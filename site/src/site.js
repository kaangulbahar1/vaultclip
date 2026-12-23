(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const lang = root.lang;
  root.classList.add('js');

  // The same row layout as the app: clips keep their shape and full rows end flush.
  const justify = (ratios, width, target, gap) => {
    const rows = [];
    let line = [];
    let sum = 0;
    const height = () => (width - gap * (line.length - 1)) / sum;
    const push = (h) => { rows.push({ h, line }); line = []; sum = 0; };
    ratios.forEach((r, i) => {
      line.push({ i, r });
      sum += r;
      const h = height();
      if (h > target) return;
      if (line.length > 1) {
        const without = (width - gap * (line.length - 2)) / (sum - r);
        if (without - target < target - h && without < target * 1.4) {
          const last = line.pop();
          sum -= r;
          push(without);
          line = [last];
          sum = r;
          if (height() <= target) push(height());
          return;
        }
      }
      push(h);
    });
    if (line.length) push(Math.min(target, height()));
    return rows;
  };

  const wall = $('#wall');
  let tiles = $$('.tile', wall);
  const sea = $('#clip-sea');
  const seaMedia = $('.media', sea);
  const slot = $('#slot');
  const toggle = $('#hero-toggle');
  const count = $('#count');
  const input = $('#q');
  const clear = $('#clear');
  const GAP = 12;
  let query = '';

  const fold = (s) => s.toLocaleLowerCase(lang).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
  // Folding never changes the length here except for combining marks, so matches are mapped by character.
  const mark = (text, wanted) => {
    const chars = [...text];
    const folded = chars.map(fold);
    const flat = folded.join('');
    const at = flat.indexOf(wanted);
    if (at < 0) return null;
    let from = 0;
    let seen = 0;
    while (seen + folded[from].length <= at) seen += folded[from++].length;
    let to = from;
    let need = at + wanted.length - seen;
    while (need > 0 && to < chars.length) need -= folded[to++].length;
    const hit = document.createElement('mark');
    hit.textContent = chars.slice(from, to).join('');
    return [chars.slice(0, from).join(''), hit, chars.slice(to).join('')];
  };

  // The travelling clip closes the first row, so its way there stays clear of the text on the left.
  const endFirstRow = (width, target) => {
    const others = tiles.filter((t) => t !== sea);
    for (let k = 1; k < 7; k += 1) {
      const order = [...others.slice(0, k), sea, ...others.slice(k)];
      if (justify(order.map((t) => Number(t.dataset.ratio)), width, target, GAP)[0].line.length !== k + 1) continue;
      if (order.some((t, i) => t !== tiles[i])) wall.insertBefore(sea, others[k] ?? null);
      tiles = order;
      return;
    }
  };

  const place = (animate) => {
    const before = animate && !still.matches ? new Map(tiles.filter((t) => !t.hidden).map((t) => [t, t.getBoundingClientRect()])) : null;
    const wanted = fold(query.trim());
    const width = wall.clientWidth;
    const target = Math.min(wanted ? 330 : 270, wanted ? width * 0.56 : width * 0.5);
    if (!wanted) endFirstRow(width, target);
    const shown = tiles.filter((tile) => {
      const words = JSON.parse($('.words', tile).textContent);
      const hit = $('.hit', tile);
      const found = wanted ? (mark(words[2], wanted) ?? mark(words[0], wanted) ?? (fold(words[1]).includes(wanted) ? [words[0]] : null)) : [];
      tile.hidden = !found;
      hit.hidden = !wanted || !found;
      hit.replaceChildren(...(found ?? []));
      return found;
    });
    const rows = justify(shown.map((t) => Number(t.dataset.ratio)), width, target, GAP);
    let y = 0;
    for (const { h, line } of rows) {
      let x = 0;
      const row = line.map(({ i, r }) => {
        const tile = shown[i];
        tile.style.width = `${r * h}px`;
        tile.style.height = 'auto';
        tile.style.left = `${x}px`;
        tile.style.top = `${y}px`;
        x += r * h + GAP;
        return tile;
      });
      y += Math.max(...row.map((t) => t.offsetHeight)) + 18;
    }
    wall.style.height = `${y}px`;
    const n = shown.length;
    count.textContent = !wanted ? count.dataset.all : n === 0 ? count.dataset.none : n === 1 ? count.dataset.one : count.dataset.many.replace('#', n);
    clear.hidden = !query;
    $$('[data-try]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.try === query)));
    if (before) shown.forEach((tile) => {
      const old = before.get(tile);
      const now = tile.getBoundingClientRect();
      if (!old) tile.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
      else tile.animate([{ transformOrigin: '0 0', transform: `translate(${old.x - now.x}px, ${old.y - now.y}px) scale(${old.width / now.width})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.22,.8,.3,1)' });
    });
    measure();
  };

  // The clip in the opening is the clip in the wall: it travels to its place while you scroll.
  let trip = null;
  const pageBox = (el) => {
    let x = 0, y = 0;
    for (let e = el; e; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  };
  const measure = () => {
    const fly = innerWidth > 860 && !still.matches && !query;
    root.classList.toggle('fly', fly);
    if (!fly) {
      trip = null;
      seaMedia.style.transform = seaMedia.style.borderRadius = '';
      wall.style.removeProperty('--near');
      toggle.style.opacity = toggle.style.visibility = '';
      return;
    }
    const from = pageBox(slot);
    const to = pageBox(seaMedia);
    trip = { from, to, end: Math.max(1, to.y - innerHeight * 0.42) };
    draw();
  };
  const draw = () => {
    if (!trip) return;
    const { from, to, end } = trip;
    const p = Math.min(1, Math.max(0, scrollY / end));
    const e = p * p * (3 - 2 * p);
    const s = 1 + (from.w / to.w - 1) * (1 - e);
    seaMedia.style.transform = p === 1 ? '' : `translate(${(from.x - to.x) * (1 - e)}px, ${(from.y - to.y) * (1 - e)}px) scale(${s})`;
    seaMedia.style.borderRadius = p === 0 ? `${18 / s}px ${18 / s}px 0 0` : `${(18 - 8 * e) / s}px`;
    toggle.style.opacity = String(Math.max(0, 1 - p * 12));
    toggle.style.visibility = p > 0.09 ? 'hidden' : '';
    wall.style.setProperty('--near', String(Math.min(1, Math.max(0, (p - 0.55) / 0.4))));
  };
  let queued = false;
  addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; draw(); });
  }, { passive: true });

  const ask = (text) => { query = text; if (input.value !== text) input.value = text; place(true); };
  input.addEventListener('input', () => ask(input.value));
  $('#find').addEventListener('submit', (e) => e.preventDefault());
  $$('[data-try]').forEach((b) => b.addEventListener('click', () => ask(b.dataset.try === query ? '' : b.dataset.try)));
  clear.addEventListener('click', () => { ask(''); input.focus(); });

  // Clips play while pointed at, or when pressed.
  const start = (video) => {
    if (!video.src) video.src = video.dataset.src;
    video.play().catch(() => {});
  };
  tiles.forEach((tile) => {
    if (tile === sea) return;
    const video = $('video', tile);
    if (matchMedia('(hover: hover)').matches && !still.matches) {
      tile.addEventListener('pointerenter', () => start(video));
      tile.addEventListener('pointerleave', () => video.pause());
    }
    $('.media', tile).addEventListener('click', () => (video.paused ? start(video) : video.pause()));
  });

  const hero = $('#hero');
  const seaVideo = $('video', sea);
  seaVideo.poster = hero.poster;
  let playing = !still.matches;
  const current = () => (root.classList.contains('fly') ? seaVideo : hero);
  const sync = () => {
    const other = current() === hero ? seaVideo : hero;
    if (!other.paused) other.pause();
    if (playing) start(current()); else current().pause();
    toggle.classList.toggle('off', !playing);
    toggle.setAttribute('aria-label', playing ? toggle.dataset.pause : toggle.dataset.play);
  };
  hero.dataset.src = hero.currentSrc || '/clips/sea.mp4';
  toggle.addEventListener('click', () => { playing = !playing; sync(); });
  seaMedia.addEventListener('click', () => { playing = !playing; sync(); });

  // Save button: idle, progress, saved.
  const save = $('#save-button');
  const say = $('#save-say');
  save.addEventListener('click', () => {
    if (save.dataset.state === 'busy') return;
    if (save.dataset.state === 'done') { say.textContent = save.dataset.again; return; }
    save.dataset.state = 'busy';
    say.textContent = save.dataset.busy;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / (still.matches ? 1 : 1300));
      save.style.setProperty('--done', p * 100);
      if (p < 1) { requestAnimationFrame(step); return; }
      save.dataset.state = 'done';
      say.textContent = save.dataset.done;
    };
    requestAnimationFrame(step);
  });

  // Folder layouts, built the way the app builds them.
  const layouts = $('#layouts');
  const pill = $('.pill', layouts);
  const tree = $('#tree');
  const files = JSON.parse(tree.dataset.files);
  const folder = {
    a: (f) => [f.site, f.who, f.month],
    b: (f) => [f.site, f.who],
    c: (f) => [f.where, f.site, f.who],
    d: (f) => [f.month, f.site]
  };
  const list = () => {
    const chosen = $('input:checked', layouts);
    const label = chosen.parentElement;
    pill.style.transform = `translate(${label.offsetLeft}px, ${label.offsetTop}px) scale(${label.offsetWidth / 100}, ${label.offsetHeight / 44})`;
    tree.replaceChildren(...files.map((f) => ({ f, at: folder[chosen.value](f).join(' / ') })).sort((a, b) => a.at.localeCompare(b.at, lang)).map(({ f, at }) => {
      const li = document.createElement('li');
      const img = Object.assign(document.createElement('img'), { src: `/clips/${f.scene}.webp`, alt: '', width: 34, height: 44 });
      const b = Object.assign(document.createElement('b'), { textContent: at });
      const span = Object.assign(document.createElement('span'), { textContent: f.name });
      li.append(img, b, span);
      return li;
    }));
  };
  layouts.addEventListener('change', () => {
    list();
    if (!still.matches) $$('li', tree).forEach((li, i) => li.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: i * 25, fill: 'backwards', easing: 'ease-out' }));
  });

  // Trim: the clip repeats between the two handles.
  const cut = $('#cut');
  const [a, b] = [$('#cut-a'), $('#cut-b')];
  const strip = $('#strip');
  const out = $('#cut-say');
  const LENGTH = 6;
  const seconds = (n) => n.toFixed(1).replace('.', out.dataset.lang === 'tr' ? ',' : '.');
  const clock = (n) => `0:${n < 10 ? '0' : ''}${seconds(n)}`;
  const trim = (moved) => {
    if (b.value - a.value < 0.5) {
      if (moved === a) a.value = b.value - 0.5; else b.value = Number(a.value) + 0.5;
      if (b.value - a.value < 0.5) a.value = b.value - 0.5;
    }
    const from = Number(a.value), to = Number(b.value);
    $('.shade.a', strip).style.transform = `scaleX(${from / LENGTH})`;
    $('.shade.b', strip).style.transform = `scaleX(${1 - to / LENGTH})`;
    [a, b].forEach((el) => el.setAttribute('aria-valuetext', `${seconds(Number(el.value))} s`));
    out.textContent = out.dataset.template.replace('{a}', clock(from)).replace('{b}', clock(to)).replace('{d}', seconds(to - from));
    if (moved && cut.readyState > 0) cut.currentTime = moved === a ? from : Math.max(from, to - 0.05);
  };
  [a, b].forEach((el) => {
    el.addEventListener('input', () => { cut.pause(); trim(el); });
    el.addEventListener('change', () => { if (!still.matches) { cut.currentTime = Number(a.value); cut.play().catch(() => {}); } });
  });
  const head = $('.head', strip);
  let seen = false;
  const tick = () => {
    if (!seen) return;
    if (!cut.paused && (cut.currentTime >= b.value || cut.currentTime < a.value - 0.2 || cut.ended)) cut.currentTime = Number(a.value);
    head.style.transform = `translateX(${(cut.currentTime / LENGTH) * strip.clientWidth}px)`;
    requestAnimationFrame(tick);
  };
  cut.addEventListener('ended', () => { cut.currentTime = Number(a.value); cut.play().catch(() => {}); });
  cut.addEventListener('click', () => (cut.paused ? cut.play().catch(() => {}) : cut.pause()));
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    if (!seen) { cut.pause(); return; }
    if (!still.matches) { if (cut.currentTime < a.value) cut.currentTime = Number(a.value); cut.play().catch(() => {}); }
    requestAnimationFrame(tick);
  }, { threshold: 0.25 }).observe(cut);

  // Main buttons lean a little towards the pointer.
  if (matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (e) => {
      if (still.matches) return;
      $$('[data-magnet]').forEach((el) => {
        const box = el.getBoundingClientRect();
        const dx = e.clientX - (box.x + box.width / 2);
        const dy = e.clientY - (box.y + box.height / 2);
        const near = Math.abs(dx) < box.width / 2 + 60 && Math.abs(dy) < box.height / 2 + 60;
        el.style.transform = near ? `translate(${Math.max(-7, Math.min(7, dx * 0.08))}px, ${Math.max(-5, Math.min(5, dy * 0.12))}px)` : '';
      });
    }, { passive: true });
  }

  const refresh = () => { place(false); list(); trim(); sync(); };
  let timer = 0;
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(refresh, 120); });
  still.addEventListener('change', () => { playing = !still.matches; refresh(); });
  refresh();
  document.fonts?.ready.then(refresh);
  addEventListener('load', measure);
})();
