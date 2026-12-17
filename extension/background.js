const BRIDGE_PORTS = [47821, 38421, 29421];
let cachedBase = null;

async function getDefaults() {
  const res = await chrome.storage.local.get(['selectedCollection', 'selectedFormat']);
  return {
    collection: res.selectedCollection || 'Inbox',
    format: res.selectedFormat || 'mp4'
  };
}

async function findBridgeBase() {
  const stored = await chrome.storage.local.get(['bridgePort']);
  const ports = [];
  if (stored.bridgePort) ports.push(stored.bridgePort);
  for (const port of BRIDGE_PORTS) {
    if (!ports.includes(port)) ports.push(port);
  }
  for (const port of ports) {
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/health`, {
        signal: AbortSignal.timeout(10000)
      });
      const data = await resp.json();
      if (data && data.app === 'VaultClip') {
        await chrome.storage.local.set({ bridgePort: port });
        return `http://127.0.0.1:${port}`;
      }
    } catch {
      // try next port
    }
  }
  throw new Error('VaultClip Desktop app is not running');
}

async function requestBridge(base, path, options = {}) {
  const resp = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  return resp.json();
}

async function fetchBridge(path, options = {}) {
  if (!cachedBase) {
    cachedBase = await findBridgeBase();
  }
  try {
    return await requestBridge(cachedBase, path, options);
  } catch {
    cachedBase = null;
    cachedBase = await findBridgeBase();
    return await requestBridge(cachedBase, path, options);
  }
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
        // The app is reachable but refused the link (not a video, rate limit): pass its reason on.
        sendResponse({ ok: Boolean(data.ok), data, rejected: !data.ok, error: data.ok ? undefined : data.error });
      } catch {
        sendResponse({ ok: false, error: 'VaultClip Desktop is offline. Open VaultClip app first.' });
      }
    })();
    return true;
  }

  return false;
});
