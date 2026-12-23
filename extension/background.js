const BRIDGE_PORTS = [47821, 38421, 29421];
let cachedBase = null;
// Shown to the user (button tooltip), so it follows the browser language like the other texts.
const offlineError = () => chrome.i18n.getMessage('errOffline') || 'VaultClip is not running.';

// What was chosen in the popup. Nothing chosen: the app uses its own defaults and rules.
async function getDefaults() {
  const res = await chrome.storage.local.get(['selectedCollection', 'selectedFormat']);
  return { collection: res.selectedCollection, format: res.selectedFormat };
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
  throw new Error('bridge not found'); // internal; callers show errOffline
}

async function requestBridge(base, path, options = {}) {
  const { withStatus, ...fetchOptions } = options;
  const resp = await fetch(`${base}${path}`, {
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(fetchOptions.headers || {})
    }
  });
  const data = await resp.json();
  return withStatus ? { status: resp.status, data } : data;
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
      .catch(() => sendResponse({ ok: false, error: offlineError() }));
    return true;
  }

  if (message.type === 'GET_STATUS') {
    fetchBridge('/status')
      .then((data) => sendResponse({ ok: true, data }))
      .catch(() => sendResponse({ ok: false, error: offlineError() }));
    return true;
  }

  if (message.type === 'CHECK_URL') {
    (async () => {
      try {
        const defaults = await getDefaults();
        const fmt = message.format || defaults.format;
        const query = new URLSearchParams({ url: message.url, ...(fmt ? { format: fmt } : {}) });
        const data = await fetchBridge(`/check?${query}`);
        // Apps before 2.0 answer with the whole item instead of its id.
        sendResponse({ ok: true, data: { ...data, itemId: data.itemId ?? data.item?.id ?? null } });
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  // Shows a saved video in the app window.
  if (message.type === 'OPEN_ITEM') {
    fetchBridge('/open', { method: 'POST', body: JSON.stringify({ itemId: message.itemId }) })
      .then((data) => sendResponse({ ok: Boolean(data.ok) }))
      .catch(() => sendResponse({ ok: false, error: offlineError() }));
    return true;
  }

  if (message.type === 'ENQUEUE_DOWNLOAD') {
    (async () => {
      try {
        const defaults = await getDefaults();
        const collection = message.collection || defaults.collection;
        const format = message.format || defaults.format;
        const { status, data } = await fetchBridge('/download', {
          withStatus: true,
          method: 'POST',
          body: JSON.stringify({
            url: message.url,
            collection,
            format,
            tags: message.tags || [],
            // The app writes its refusal reason in this language, so it matches the extension's own texts.
            lang: chrome.i18n.getUILanguage()
          })
        });
        // 400 = the app refused this link (not a video page); its reason follows the browser language.
        // Other errors (403 trust check, 429 rate limit) keep the generic failure.
        const rejected = !data.ok && status === 400;
        sendResponse({ ok: Boolean(data.ok), data, rejected, error: data.ok ? undefined : data.error });
      } catch {
        sendResponse({ ok: false, error: offlineError() });
      }
    })();
    return true;
  }

  return false;
});
