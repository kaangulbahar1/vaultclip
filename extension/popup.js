const statusPill = document.getElementById('status-pill');
const collectionSelect = document.getElementById('collection-select');
const formatSelect = document.getElementById('format-select');
const downloadTabBtn = document.getElementById('download-tab-btn');
const jobsList = document.getElementById('jobs-list');

async function init() {
  const stored = await chrome.storage.local.get(['selectedCollection', 'selectedFormat']);
  const health = await chrome.runtime.sendMessage({ type: 'CHECK_HEALTH' });

  if (health && health.ok) {
    statusPill.textContent = health.data.engineReady ? 'Connected' : 'App Ready (No Engine)';
    statusPill.classList.add('online');

    const collections = health.data.collections || ['Inbox'];
    collectionSelect.innerHTML = '';
    for (const col of collections) {
      const opt = document.createElement('option');
      opt.value = col;
      opt.textContent = col;
      collectionSelect.appendChild(opt);
    }
    collectionSelect.value = stored.selectedCollection || health.data.defaultCollection || collections[0];
    formatSelect.value = stored.selectedFormat || health.data.defaultFormat || 'mp4';
    downloadTabBtn.disabled = false;
  } else {
    statusPill.textContent = 'App Offline';
    downloadTabBtn.disabled = true;
  }

  const statusRes = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
  if (statusRes && statusRes.ok) {
    const jobs = statusRes.data.jobs || [];
    jobsList.innerHTML = '';
    for (const j of jobs.slice(0, 6)) {
      const div = document.createElement('div');
      div.className = 'job-item';
      div.textContent = `[${j.status}] ${(j.format || 'mp4').toUpperCase()} · ${j.creatorHandle || j.platform} — ${j.title || j.url}`;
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

downloadTabBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) return;
  const tabMsg = document.getElementById('tab-msg');
  if (tabMsg) tabMsg.textContent = '';
  downloadTabBtn.disabled = true;
  downloadTabBtn.textContent = 'Sending...';
  const res = await chrome.runtime.sendMessage({
    type: 'ENQUEUE_DOWNLOAD',
    url: tab.url,
    collection: collectionSelect.value,
    format: formatSelect.value
  });
  downloadTabBtn.textContent = res && res.ok ? 'Queued ✓' : res && res.rejected ? "Can't save" : 'Failed';
  // Show the app's reason (TR/EN) when it refused the link, e.g. this tab is not a video page.
  if (tabMsg) tabMsg.textContent = res && res.rejected && res.error ? res.error : '';
  setTimeout(() => {
    downloadTabBtn.disabled = false;
    downloadTabBtn.textContent = 'Save Current Tab';
    if (tabMsg) tabMsg.textContent = '';
  }, res && res.rejected ? 4000 : 1500);
});

void init();
