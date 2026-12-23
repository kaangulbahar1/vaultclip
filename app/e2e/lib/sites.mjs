// Small copies of the parts of X, Instagram and TikTok pages the save button looks for. Served to the
// in-app browser through CDP, so the button is tested without asking the real sites anything.
const icon = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${d}"></path></svg>`;

const xPost = (user, id) => `
<article data-href="/${user}/status/${id}" style="width:560px;padding:12px;border-bottom:1px solid #ccc">
  <a href="/${user}">${user}</a> <a href="/${user}/status/${id}"><time>1s</time></a>
  <div style="width:300px;height:200px;background:#345"><video style="width:300px;height:200px" src="data:,"></video></div>
  <div class="bar" style="display:flex;gap:24px;color:rgb(83,100,113)">
    <button data-engagement-action="reply" style="color:inherit;border:0;background:none">${icon('M2 2h20v14H2z')}</button>
    <button data-engagement-action="like" style="color:inherit;border:0;background:none">${icon('M12 21L2 9l5-5 5 4 5-4 5 5z')}</button>
    <button data-engagement-action="share" aria-label="Share" style="color:inherit;border:0;background:none">${icon('M12 2l6 6h-4v8h-4V8H6z')}</button>
  </div>
</article>`;

export const PAGES = {
  x: `<!doctype html><title>X</title><body style="margin:0"><main>${xPost('kaydeden', '1234500001')}${xPost('digeri', '1234500002')}</main></body>`,
  instagram: `<!doctype html><title>Instagram</title><body style="margin:0"><main><article style="width:470px">
    <a href="/kiyida/">kiyida</a><a href="/kiyida/reel/DTESTreel01/"><time>1 sa</time></a>
    <video style="width:300px;height:300px;background:#345" src="data:,"></video>
    <section style="display:flex;justify-content:space-between;width:470px">
      <div style="display:flex"><div role="button" tabindex="0">${icon('M12 21L2 9l5-5 5 4 5-4 5 5z')}</div></div>
      <div><div><div role="button" tabindex="0"><div><svg aria-label="Kaydet" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"><title>Kaydet</title><polygon points="20 21 12 13.44 4 21 4 3 20 3 20 21"></polygon></svg></div></div></div></div>
    </section></article></main></body>`,
  tiktok: `<!doctype html><title>TikTok</title><body style="margin:0"><main><article data-e2e="recommend-list-item-container" style="display:flex;width:600px">
    <div id="xgwrapper-0-7300000000000000001" style="width:300px;height:500px;background:#345"><video style="width:300px;height:500px" src="data:,"></video></div>
    <section style="display:flex;flex-direction:column;align-items:center;gap:8px;flex:none">
      <a href="/@mavisu">a</a>
      <button style="border:0;background:none"><span data-e2e="like-icon" style="display:flex;width:48px;height:48px;border-radius:50%;background:#eee">${icon('M12 21L2 9l5-5 5 4 5-4 5 5z')}</span><strong>12</strong></button>
      <button style="border:0;background:none"><span data-e2e="share-icon" style="display:flex;width:48px;height:48px;border-radius:50%;background:#eee">${icon('M12 2l6 6h-4v8h-4V8H6z')}</span><strong>3</strong></button>
    </section></article></main></body>`
};

const SITE_HOSTS = { x: /^https:\/\/(?:www\.)?x\.com\//, instagram: /^https:\/\/www\.instagram\.com\//, tiktok: /^https:\/\/www\.tiktok\.com\// };

/** Answers every request of one page target with the copies above; nothing leaves the machine. */
export async function serveSites(cdp) {
  const asked = [];
  cdp.onEvent((method, params) => {
    if (method !== 'Fetch.requestPaused') return;
    const { url } = params.request;
    asked.push(url);
    const site = Object.keys(SITE_HOSTS).find((s) => SITE_HOSTS[s].test(url));
    const document = params.resourceType === 'Document' && site;
    void cdp
      .send('Fetch.fulfillRequest', {
        requestId: params.requestId,
        responseCode: document ? 200 : 404,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
        body: Buffer.from(document ? PAGES[site] : '').toString('base64')
      })
      .catch(() => {});
  });
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }, { urlPattern: 'http://*' }] });
  return asked;
}
