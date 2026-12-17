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
        rect.top >= window.innerHeight ||
        // Off-screen sideways too: TikTok keeps preview videos in carousels left/right of the viewport.
        rect.right < 80 ||
        rect.left > window.innerWidth - 80
      ) {
        btn.style.display = 'none';
        continue;
      }
      btn.style.display = '';
      btn.style.top = `${Math.max(rect.top, 0) + 12}px`;
      const right = Math.min(rect.right, window.innerWidth);
      btn.style.left = `${Math.max(right - btn.offsetWidth - 12, 4)}px`;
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

  function markSaved(btn) {
    btn.textContent = 'Saved ✓';
    btn.classList.remove('error');
    btn.classList.add('saved');
  }

  // Follows the job until it ends (rules in poll.js). url lets it ask the library when the job
  // has left the app's recent list (removed, or the app restarted).
  function pollJobUntilDone(btn, jobId, url) {
    const { POLL_MS, nextStep } = globalThis.VaultClipPoll;
    const startedAt = Date.now();
    let busy = false;

    const finish = () => {
      clearInterval(timer);
      clearActiveJob(jobId);
    };

    async function pollOnce() {
      const res = await sendMessage({ type: 'GET_STATUS' });
      const job = res && res.ok && res.data?.jobs ? res.data.jobs.find((j) => j.id === jobId) : undefined;
      const step = nextStep(job, Date.now() - startedAt);
      if (step.state === 'timeout') {
        finish();
        btn.textContent = 'Open App';
        btn.title = 'Still working? Check the VaultClip app.';
      } else if (step.state === 'missing') {
        if (!url || !res || !res.ok) return;
        const check = await sendMessage({ type: 'CHECK_URL', url });
        if (check && check.ok && check.data?.exists) {
          finish();
          markSaved(btn);
        }
      } else if (step.state === 'saved') {
        finish();
        markSaved(btn);
      } else if (step.state === 'failed') {
        finish();
        btn.textContent = 'Failed';
        btn.classList.remove('saved');
        btn.classList.add('error');
        btn.title = job.error || 'Download failed';
      } else if (step.state === 'progress') {
        btn.textContent = `${job.progress}%`;
      } else if (step.state === 'organizing') {
        btn.textContent = 'Saving...';
      }
    }

    const timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        await pollOnce();
      } finally {
        busy = false;
      }
    }, POLL_MS);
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
      pollJobUntilDone(btn, activeJobId, initialUrl);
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
          pollJobUntilDone(btn, job.id, targetUrl);
        } else {
          btn.textContent = 'Queued ✓';
          btn.classList.add('saved');
        }
      } else if (res?.rejected) {
        // The app answered but refused the link; its reason is already in the app's language.
        btn.textContent = "Can't save";
        btn.classList.add('error');
        btn.title = res.error || '';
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

  function scanPage() {
    const host = window.location.hostname;
    if (host.includes('x.com') || host.includes('twitter.com')) {
      scanTwitter();
    } else if (host.includes('instagram.com')) {
      scanInstagram();
    } else if (host.includes('tiktok.com')) {
      scanTikTok();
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
