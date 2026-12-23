// What the in-page save button needs from its surroundings, in a browser with the extension: texts from
// _locales and the background worker that talks to the app. Inside the VaultClip app the same button
// runs with another host (app/scripts/build-browse.mjs), so sites.js and content.js never touch chrome.*.
(() => {
  function send(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
          else resolve(response || { ok: false });
        });
      } catch {
        // The extension was reloaded or removed while this page stayed open.
        resolve({ ok: false });
      }
    });
  }

  globalThis.VaultClipHost = {
    msg: (key, subs) => chrome.i18n.getMessage(key, subs) || key,
    save: (url) => send({ type: 'ENQUEUE_DOWNLOAD', url }),
    status: () => send({ type: 'GET_STATUS' }),
    check: (url) => send({ type: 'CHECK_URL', url }),
    open: (itemId) => send({ type: 'OPEN_ITEM', itemId })
  };
})();
