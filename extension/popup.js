const statusPill = document.getElementById('status-pill');
const collectionSelect = document.getElementById('collection-select');
const formatSelect = document.getElementById('format-select');
const downloadTabBtn = document.getElementById('download-tab-btn');
const downloadTabLabel = downloadTabBtn.querySelector('.btn-label');
const jobsList = document.getElementById('jobs-list');

// Texts follow the browser's language (_locales/tr, _locales/en; English for any other language).
const msg = (key, subs) => chrome.i18n.getMessage(key, subs) || key;

function applyI18n() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = msg(el.dataset.i18n);
  }
}

// The state lives in data-state (tests and styles read it); the text is only its translation.
function setPill(state, key) {
  statusPill.dataset.state = state;
  statusPill.textContent = msg(key);
  statusPill.classList.toggle('online', state === 'connected' || state === 'no-engine');
}

function setTabButton(state, key) {
  downloadTabBtn.dataset.state = state;
  downloadTabLabel.textContent = msg(key);
}

const JOB_STATUS_KEYS = {
  queued: 'jobQueued',
  fetching_info: 'jobFetching',
  organizing: 'jobOrganizing',
  completed: 'jobCompleted',
  duplicate: 'jobDuplicate',
  failed: 'jobFailed',
  cancelled: 'jobCancelled'
};

// Brand names, not translated: the app also says "X", never the internal key "twitter" (QA 1.2.1 F2).
const PLATFORM_NAMES = { twitter: 'X', tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', reddit: 'Reddit' };

function platformName(platform) {
  return PLATFORM_NAMES[platform] || platform || '';
}

function jobStatusText(job) {
  if (job.status === 'downloading') return msg('jobDownloading', [String(job.progress ?? 0)]);
  return JOB_STATUS_KEYS[job.status] ? msg(JOB_STATUS_KEYS[job.status]) : String(job.status);
}

// A failed message (service worker restarting) counts as "app not reachable", never a stuck popup.
async function send(message) {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch {
    return { ok: false };
  }
}

async function init() {
  applyI18n();
  const stored = await chrome.storage.local.get(['selectedCollection', 'selectedFormat']);
  const health = await send({ type: 'CHECK_HEALTH' });

  if (health && health.ok) {
    if (health.data.engineReady) setPill('connected', 'statusConnected');
    else setPill('no-engine', 'statusNoEngine');

    const collections = health.data.collections || ['Inbox'];
    collectionSelect.innerHTML = '';
    for (const col of collections) {
      const opt = document.createElement('option');
      opt.value = col;
      // "Inbox" is the app's internal name for videos without a collection.
      opt.textContent = col === 'Inbox' ? msg('inboxName') : col;
      collectionSelect.appendChild(opt);
    }
    // A collection that was renamed or removed in the app is not a choice any more.
    const chosen = collections.includes(stored.selectedCollection) ? stored.selectedCollection : null;
    if (stored.selectedCollection && !chosen) await chrome.storage.local.remove('selectedCollection');
    collectionSelect.value = chosen || health.data.defaultCollection || collections[0];
    formatSelect.value = stored.selectedFormat || health.data.defaultFormat || 'mp4';
    downloadTabBtn.disabled = false;
  } else {
    setPill('offline', 'statusOffline');
    downloadTabBtn.disabled = true;
    document.getElementById('tab-msg').textContent = msg('errOffline');
  }

  const statusRes = await send({ type: 'GET_STATUS' });
  if (statusRes && statusRes.ok) {
    const jobs = statusRes.data.jobs || [];
    jobsList.innerHTML = '';
    for (const j of jobs.slice(0, 6)) {
      const div = document.createElement('div');
      div.className = 'job-item';
      div.dataset.status = j.status;
      div.textContent = `${jobStatusText(j)} · ${(j.format || 'mp4').toUpperCase()} · ${j.creatorHandle || platformName(j.platform)} — ${j.title || j.url}`;
      jobsList.appendChild(div);
    }
  }
}

collectionSelect.addEventListener('change', async () => {
  await chrome.storage.local.set({ selectedCollection: collectionSelect.value });
});

formatSelect.addEventListener('change', async () => {
  await chrome.storage.local.set({ selectedFormat: formatSelect.value });
});

// The browser stores do not allow extensions that save from YouTube, so this one never does (D-052).
// A copied YouTube link still works: the app picks it up from the clipboard.
const isYouTube = (url) => /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be)\//i.test(url);

downloadTabBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) return;
  const tabMsg = document.getElementById('tab-msg');
  if (tabMsg) tabMsg.textContent = '';
  if (isYouTube(tab.url)) {
    if (tabMsg) tabMsg.textContent = msg('notHere');
    return;
  }
  downloadTabBtn.disabled = true;
  setTabButton('sending', 'saveTabSending');
  const res = await send({
    type: 'ENQUEUE_DOWNLOAD',
    url: tab.url,
    collection: collectionSelect.value,
    format: formatSelect.value
  });
  if (res && res.ok) setTabButton('queued', 'saveTabQueued');
  else if (res && res.rejected) setTabButton('rejected', 'cantSave');
  else setTabButton('failed', 'failed');
  // Show the app's reason (in the app's language) when it refused the link, e.g. not a video page.
  if (tabMsg) tabMsg.textContent = res && res.rejected && res.error ? res.error : '';
  setTimeout(() => {
    downloadTabBtn.disabled = false;
    setTabButton('idle', 'saveTab');
    if (tabMsg) tabMsg.textContent = '';
  }, res && res.rejected ? 4000 : 1500);
});

void init();
