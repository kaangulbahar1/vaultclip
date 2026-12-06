const BRIDGE_BASE = 'http://127.0.0.1:47821';

async function getDefaults() {
  const res = await chrome.storage.local.get(['selectedCollection', 'selectedFormat']);
  return {
    collection: res.selectedCollection || 'Inbox',
    format: res.selectedFormat || 'mp4'
  };
}

async function fetchBridge(path, options = {}) {
  const resp = await fetch(`${BRIDGE_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  return resp.json();
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === 'CHECK_HEALTH') {
    fetchBridge('/health')
      .then((data) => sendResponse({ ok: true, data }))
      .catch(() => sendResponse({ ok: false, error: 'VaultClip Desktop app is not running' }));
    return true;
  }

  if (message.type === 'GET_STATUS') {
    fetchBridge('/status')
      .then((data) => sendResponse({ ok: true, data }))
      .catch(() => sendResponse({ ok: false, error: 'VaultClip Desktop app is not running' }));
    return true;
  }

  if (message.type === 'CHECK_URL') {
    (async () => {
      try {
        const defaults = await getDefaults();
        const fmt = message.format || defaults.format;
        const data = await fetchBridge(`/check?url=${encodeURIComponent(message.url)}&format=${encodeURIComponent(fmt)}`);
        sendResponse({ ok: true, data });
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  if (message.type === 'ENQUEUE_DOWNLOAD') {
    (async () => {
      try {
        const defaults = await getDefaults();
        const collection = message.collection || defaults.collection;
        const format = message.format || defaults.format;
        const data = await fetchBridge('/download', {
          method: 'POST',
          body: JSON.stringify({
            url: message.url,
            collection,
            format,
            tags: message.tags || []
          })
        });
        sendResponse({ ok: Boolean(data.ok), data });
      } catch {
        sendResponse({ ok: false, error: 'VaultClip Desktop is offline. Open VaultClip app first.' });
      }
    })();
    return true;
  }

  return false;
});
