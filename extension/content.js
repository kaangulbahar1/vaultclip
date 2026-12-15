(() => {
  const PROCESSED_ATTR = 'data-vaultclip-attached';
  const activeJobs = new Map();
  const floating = [];

  function getFloatingLayer() {
    let layer = document.getElementById('vaultclip-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'vaultclip-layer';
      document.body.appendChild(layer);
    }
    return layer;
  }

  function positionFloating() {
    for (let i = floating.length - 1; i >= 0; i--) {
      const { btn, anchor } = floating[i];
      if (!anchor.isConnected) {
        btn.remove();
        floating.splice(i, 1);
        continue;
      }
      const rect = anchor.getBoundingClientRect();
      if (
        rect.width === 0 ||
        rect.height === 0 ||
        rect.bottom <= 0 ||
        rect.top >= window.innerHeight
      ) {
        btn.style.display = 'none';
        continue;
      }
      btn.style.display = '';
      btn.style.top = `${Math.max(rect.top, 0) + 12}px`;
      btn.style.left = `${rect.right - btn.offsetWidth - 12}px`;
    }
  }

  function addFloatingButton(btn, anchor) {
    floating.push({ btn, anchor });
    getFloatingLayer().appendChild(btn);
    positionFloating();
  }

  function clearActiveJob(jobId) {
    for (const [url, id] of activeJobs) {
      if (id === jobId) activeJobs.delete(url);
    }
  }

  function sendMessage(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(response || { ok: false });
          }
        });
      } catch {
        resolve({ ok: false });
      }
    });
  }

  function pollJobUntilDone(btn, jobId) {
    let attempts = 0;
    const timer = setInterval(async () => {
      attempts += 1;
      if (attempts > 40) {
        clearInterval(timer);
        return;
      }
      const res = await sendMessage({ type: 'GET_STATUS' });
      if (!res || !res.ok || !res.data?.jobs) return;
      const job = res.data.jobs.find((j) => j.id === jobId);
      if (!job) return;

      if (job.status === 'completed' || job.status === 'duplicate') {
        clearActiveJob(jobId);
        btn.textContent = 'Saved ✓';
        btn.classList.remove('error');
        btn.classList.add('saved');
        clearInterval(timer);
      } else if (job.status === 'failed') {
        clearActiveJob(jobId);
        btn.textContent = 'Failed';
        btn.classList.remove('saved');
        btn.classList.add('error');
        btn.title = job.error || 'Download failed';
        clearInterval(timer);
      } else if (job.status === 'downloading') {
        btn.textContent = `${job.progress}%`;
      } else if (job.status === 'organizing') {
        btn.textContent = 'Saving...';
      }
    }, 1500);
  }

  function createButton(getUrl, extraClass = '') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `vaultclip-btn ${extraClass}`.trim();
    btn.textContent = 'Save';

    const initialUrl = getUrl();
    const activeJobId = initialUrl ? activeJobs.get(initialUrl) : null;
    if (activeJobId) {
      btn.textContent = 'Queued...';
      pollJobUntilDone(btn, activeJobId);
    } else if (initialUrl) {
      void sendMessage({ type: 'CHECK_URL', url: initialUrl }).then((res) => {
        if (res && res.ok && res.data?.exists) {
          btn.textContent = 'Saved ✓';
          btn.classList.add('saved');
        }
      });
    }

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const targetUrl = getUrl();
      if (!targetUrl) {
        btn.textContent = 'No URL';
        btn.classList.add('error');
        return;
      }

      btn.textContent = 'Queue...';
      btn.classList.remove('error', 'saved');

      const res = await sendMessage({ type: 'ENQUEUE_DOWNLOAD', url: targetUrl });
      if (res && res.ok) {
        const job = res.data?.job;
        if (job?.status === 'duplicate' || job?.status === 'completed') {
          btn.textContent = 'Saved ✓';
          btn.classList.add('saved');
        } else if (job?.id) {
          activeJobs.set(targetUrl, job.id);
          btn.textContent = 'Queued...';
          pollJobUntilDone(btn, job.id);
        } else {
          btn.textContent = 'Queued ✓';
          btn.classList.add('saved');
        }
      } else {
        btn.textContent = 'Open App';
        btn.classList.add('error');
        btn.title = res?.error || 'Open VaultClip Desktop app first';
      }
    });

    return btn;
  }

  function scanTwitter() {
    const tweets = document.querySelectorAll('article');
    for (const tweet of tweets) {
      const hasVideo = Boolean(
        tweet.querySelector('video, [data-testid="videoPlayer"], [data-testid="videoComponent"]')
      );
      if (!hasVideo) continue;

      const groups = Array.from(tweet.querySelectorAll('div[role="group"]'));
      const actionBars = groups.filter(
        (g) => !g.querySelector('video') && g.querySelectorAll('button').length >= 3
      );
      const actionBar = actionBars[actionBars.length - 1];
      if (!actionBar) continue;
      if (actionBar.querySelector('.vaultclip-btn')) continue;

      const getTweetUrl = () => {
        const links = tweet.querySelectorAll('a[href*="/status/"]');
        for (const a of links) {
          const href = a.getAttribute('href') || '';
          const match = href.match(/^\/[^/]+\/status\/\d+/);
          if (match) {
            return `${window.location.origin}${match[0]}`;
          }
        }
        return window.location.href.includes('/status/') ? window.location.href : null;
      };

      const btn = createButton(getTweetUrl);
      btn.style.marginLeft = '8px';
      actionBar.appendChild(btn);
    }
  }

  function scanInstagram() {
    const videos = document.querySelectorAll(`video:not([${PROCESSED_ATTR}])`);
    for (const video of videos) {
      const container = video.closest('article') || video.parentElement;
      if (!container) continue;

      video.setAttribute(PROCESSED_ATTR, '1');

      const getIgUrl = () => {
        const link = container.querySelector('a[href*="/reel/"], a[href*="/p/"], a[href*="/reels/"]');
        if (link) {
          const href = link.getAttribute('href');
          if (href) return new URL(href, window.location.origin).toString();
        }
        return window.location.href;
      };

      const btn = createButton(getIgUrl, 'vaultclip-floating');
      addFloatingButton(btn, video);
    }
  }

  function scanTikTok() {
    const videos = document.querySelectorAll(`video:not([${PROCESSED_ATTR}])`);
    for (const video of videos) {
      const container =
        video.closest('[data-e2e="feed-video"]') ||
        video.closest('[data-e2e="browse-video"]') ||
        video.parentElement;
      if (!container) continue;

      video.setAttribute(PROCESSED_ATTR, '1');

      const getTikTokUrl = () => {
        const card = video.closest('[data-e2e="user-post-item"], [data-e2e="feed-video"]') || container;
        const link = card.querySelector('a[href*="/video/"]');
        if (link) {
          const href = link.getAttribute('href');
          if (href) return new URL(href, window.location.origin).toString();
        }
        return window.location.href;
      };

      const btn = createButton(getTikTokUrl, 'vaultclip-floating');
      addFloatingButton(btn, video);
    }
  }

  function scanYouTube() {
    if (window.location.pathname.startsWith('/shorts/')) {
      const players = document.querySelectorAll(`ytd-reel-video-renderer:not([${PROCESSED_ATTR}])`);
      for (const p of players) {
        p.setAttribute(PROCESSED_ATTR, '1');
        const actions = p.querySelector('#actions') || p;
        const btn = createButton(() => window.location.href);
        btn.style.marginTop = '8px';
        actions.appendChild(btn);
      }
    } else if (window.location.pathname === '/watch') {
      const bar = document.querySelector(`#top-level-buttons-computed:not([${PROCESSED_ATTR}])`);
      if (bar) {
        bar.setAttribute(PROCESSED_ATTR, '1');
        const btn = createButton(() => window.location.href);
        btn.style.marginLeft = '8px';
        bar.appendChild(btn);
      }
    }
  }

  function scanReddit() {
    const posts = document.querySelectorAll(`shreddit-post:not([${PROCESSED_ATTR}]), [data-testid="post-container"]:not([${PROCESSED_ATTR}])`);
    for (const post of posts) {
      const anchor = post.querySelector('video, shreddit-player');
      if (!anchor) continue;
      post.setAttribute(PROCESSED_ATTR, '1');

      const getRedditUrl = () => {
        const link = post.querySelector('a[href*="/comments/"]');
        if (link) {
          const href = link.getAttribute('href');
          if (href) return new URL(href, window.location.origin).toString();
        }
        return window.location.href;
      };

      const btn = createButton(getRedditUrl, 'vaultclip-floating');
      addFloatingButton(btn, anchor);
    }
  }

  function scanPage() {
    const host = window.location.hostname;
    if (host.includes('x.com') || host.includes('twitter.com')) {
      scanTwitter();
    } else if (host.includes('instagram.com')) {
      scanInstagram();
    } else if (host.includes('tiktok.com')) {
      scanTikTok();
    } else if (host.includes('youtube.com')) {
      scanYouTube();
    } else if (host.includes('reddit.com')) {
      scanReddit();
    }
  }

  window.addEventListener('scroll', positionFloating, { capture: true, passive: true });
  window.addEventListener('resize', positionFloating);
  setInterval(positionFloating, 300);

  scanPage();
  const observer = new MutationObserver(() => {
    scanPage();
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
