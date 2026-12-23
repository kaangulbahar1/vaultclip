// The computer's side of the phone app tests: the real desktop app with a sample archive, reachable only
// from this machine (simulators and emulators are part of it), and a page to share links from.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { ensureDemoClips, seedDemo } from '../../app/e2e/lib/demo.mjs';
import { waitFor } from '../../app/e2e/lib/harness.mjs';
import { jobsOf, libraryOf, Session } from '../../app/e2e/lib/session.mjs';

export async function startComputer({ lang = 'tr' } = {}) {
  const clips = ensureDemoClips(process.env.VAULTCLIP_DEMO_CLIPS || path.join(os.tmpdir(), 'vaultclip-demo-clips'));
  const session = new Session('mobile', { seed: (profile) => seedDemo(profile, clips, { lang }) });
  const { ui } = await session.start();
  await ui.click('$nav-phone');
  await ui.click('$phone-switch');
  await ui.wait('$phone-code');
  const code = await ui.text('$phone-code');
  const address = await ui.text('$phone-address');
  const pages = http.createServer((req, res) => {
    const link = new URL(req.url, 'http://x').searchParams.get('link') ?? '';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="tr"><meta name="viewport" content="width=device-width"><title>Paylaşım</title>
      <button style="font-size:28px;padding:24px" onclick="navigator.share({ url: ${JSON.stringify(link).replaceAll('"', '&quot;')} })">Paylaş</button></html>`);
  });
  await new Promise((done) => pages.listen(0, '127.0.0.1', done));
  return {
    ui,
    code,
    address,
    sharePage: (link) => `http://localhost:${pages.address().port}/?link=${encodeURIComponent(link)}`,
    pagePort: pages.address().port,
    phonePort: Number(address.split(':')[1]),
    /** Phone access off and on again, like a computer that sleeps. */
    async reachable(on) {
      await ui.click('$phone-switch');
      await waitFor(async () => (await ui.run(() => window.vaultclip.phone.state())).running === on, { label: `telefon bağlantısı ${on}` });
    },
    arrived: (part) => waitFor(async () => (await libraryOf(ui)).find((i) => i.url.includes(part)), { timeoutMs: 30000, label: `${part} arşive gelmeli` }),
    sizeOf: async (id) => fs.statSync((await libraryOf(ui)).find((i) => i.id === id).filePath).size,
    jobs: () => jobsOf(ui),
    devices: async () => (await ui.run(() => window.vaultclip.phone.state())).devices,
    async stop() {
      pages.close();
      pages.closeAllConnections();
      await session.end();
    }
  };
}
