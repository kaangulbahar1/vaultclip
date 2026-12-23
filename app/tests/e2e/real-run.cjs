/*
 * Real-run check for chunk 03, using the built main-process modules with the real
 * yt-dlp, ffmpeg and the local bridge. Needs network.
 *
 *   npm --prefix app run build
 *   VAULTCLIP_YTDLP=/path/to/yt-dlp npm --prefix app run test:real
 *
 * Uses a throwaway userData/library dir; never touches the real VaultClip data.
 */
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const WATCH_URL = process.env.VAULTCLIP_E2E_URL || 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
// Same video, but a URL form that carries no id VaultClip can parse (like a vm.tiktok.com
// short link): only the post-metadata canonical check can catch it.
const ALIAS_URL = process.env.VAULTCLIP_E2E_ALIAS_URL || 'https://www.youtube.com/embed/jNQXAC9IVRw';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-e2e-'));
// yt-dlp.exe unpacks itself (_MEI*) into TEMP; keep that inside tmp so the rmSync below removes it (VC-051).
fs.mkdirSync(path.join(tmp, 'tmp'), { recursive: true });
process.env.TEMP = path.join(tmp, 'tmp');
process.env.TMP = path.join(tmp, 'tmp');
app.setPath('userData', path.join(tmp, 'userData'));
// Test-only yt-dlp config: YouTube often answers subtitle requests with HTTP 429, which
// makes yt-dlp fail the whole job (pre-existing, tracked in v1.1.md). Keep going instead.
fs.mkdirSync(path.join(tmp, 'xdg', 'yt-dlp'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'xdg', 'yt-dlp', 'config'), '--ignore-errors\n');
process.env.XDG_CONFIG_HOME = path.join(tmp, 'xdg');

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

function waitForJob(manager, id, timeoutMs) {
  const done = ['completed', 'duplicate', 'failed'];
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      const job = manager.getJobs().find((j) => j.id === id);
      if (job && done.includes(job.status)) return resolve(job);
      if (Date.now() - started > timeoutMs) return reject(new Error(`job ${id} timed out (${job && job.status})`));
      setTimeout(tick, 250);
    };
    tick();
  });
}

function isJpeg(file) {
  const b = fs.readFileSync(file);
  return b.length > 100 && b[0] === 0xff && b[1] === 0xd8;
}

async function main() {
  const dist = path.join(__dirname, '..', '..', 'dist-electron', 'electron');
  const { AppStore } = require(path.join(dist, 'store.js'));
  const { DownloadEngine } = require(path.join(dist, 'engine.js'));
  const { DownloadManager } = require(path.join(dist, 'downloader.js'));
  const { LocalBridgeServer } = require(path.join(dist, 'bridge.js'));
  const { backfillThumbnails } = require(path.join(dist, 'thumbs.js'));

  const ytdlp = process.env.VAULTCLIP_YTDLP;
  if (ytdlp) {
    const binDir = path.join(app.getPath('userData'), 'bin');
    fs.mkdirSync(binDir, { recursive: true });
    fs.copyFileSync(ytdlp, path.join(binDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'));
    fs.chmodSync(path.join(binDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'), 0o755);
  }

  const port = 47900 + Math.floor(Math.random() * 80);
  const store = new AppStore();
  store.updateSettings({ downloadRoot: path.join(tmp, 'library'), bridgePort: port, cookiesBrowser: 'none' });
  const engine = new DownloadEngine();
  const status = await engine.getStatus();
  check('engine finds yt-dlp and ffmpeg', status.ytDlpInstalled && status.ffmpegInstalled, `yt-dlp ${status.ytDlpVersion}`);

  const thumbsDir = path.join(app.getPath('userData'), 'thumbs');
  const manager = new DownloadManager(store, engine, thumbsDir);
  const bridge = new LocalBridgeServer(store, engine, manager);
  bridge.start();
  await new Promise((r) => setTimeout(r, 300));

  // 0. Bridge answers extensions (with the active fallback port) and refuses everyone else.
  const health = await fetch(`http://127.0.0.1:${port}/health`, { headers: { Origin: 'chrome-extension://vaultclip-e2e' } });
  const healthBody = health.ok ? await health.json() : {};
  check('/health from an extension origin -> 200 with active port', health.status === 200 && healthBody.port === port && bridge.getPort() === port, `${health.status}, port ${healthBody.port}`);
  const foreign = await fetch(`http://127.0.0.1:${port}/health`, { headers: { Origin: 'https://evil.example' } });
  check('/health from a web page origin -> 403', foreign.status === 403, String(foreign.status));

  // 1. Real download stores a local JPEG thumbnail.
  const first = await waitForJob(manager, manager.enqueue({ url: WATCH_URL, format: 'mp4' }).id, 180000);
  check('real download completes', first.status === 'completed', first.error || first.filePath);
  const item = store.getLibrary()[0];
  if (!item) throw new Error('no library item after the first download');
  check(
    'thumbnail saved as <userData>/thumbs/<itemId>.jpg',
    item && item.thumbnailPath === path.join(thumbsDir, `${item.id}.jpg`) && fs.existsSync(item.thumbnailPath) && isJpeg(item.thumbnailPath),
    item && item.thumbnailPath
  );
  check('no thumbnail file left in the library folder', item && !fs.readdirSync(path.dirname(item.filePath)).some((f) => /\.(jpe?g|webp|png)$/i.test(f)));

  // 2. Bridge serves it behind the media token.
  const base = `http://127.0.0.1:${port}/thumb?id=${encodeURIComponent(item.id)}`;
  const ok = await fetch(`${base}&token=${bridge.getMediaToken()}`);
  const body = Buffer.from(await ok.arrayBuffer());
  check('/thumb with token -> 200 image/jpeg', ok.status === 200 && ok.headers.get('content-type') === 'image/jpeg' && body[0] === 0xff, `${ok.status}, ${body.length} bytes`);
  const noToken = await fetch(base);
  check('/thumb without token -> 403', noToken.status === 403, String(noToken.status));
  const badToken = await fetch(`${base}&token=${'0'.repeat(64)}`);
  check('/thumb with wrong token -> 403', badToken.status === 403, String(badToken.status));

  // 3. Alias URL of the same video ends as duplicate after metadata, without downloading.
  const countBefore = store.getLibrary().length;
  const alias = manager.enqueue({ url: ALIAS_URL, format: 'mp4' });
  check('alias URL is not caught by the URL-only pre-check', alias.status === 'queued', alias.status);
  const aliasDone = await waitForJob(manager, alias.id, 60000);
  check('alias URL ends as duplicate after metadata', aliasDone.status === 'duplicate', aliasDone.status);
  check('no second library item was added', store.getLibrary().length === countBefore);

  // 4. Startup backfill recreates a missing thumbnail with ffmpeg.
  fs.unlinkSync(item.thumbnailPath);
  store.updateLibraryItem(item.id, { thumbnailPath: undefined });
  const r = await backfillThumbnails(store, engine, thumbsDir, 2);
  const after = store.getLibrary().find((x) => x.id === item.id);
  check('backfill recreates the thumbnail from the video', r.created === 1 && after.thumbnailPath && isJpeg(after.thumbnailPath), JSON.stringify(r));

  // 5. Removing the item removes its thumbnail.
  const thumbFile = after.thumbnailPath;
  store.removeLibraryItems(new Set([item.id]));
  check('removing the item deletes its thumbnail', !fs.existsSync(thumbFile));

  bridge.stop();
}

app.whenReady().then(async () => {
  try {
    await main();
  } catch (err) {
    check('run finished without error', false, err && err.stack ? err.stack : String(err));
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    } catch (err) {
      check(`temp folder removed (${tmp})`, false, err && err.message ? err.message : String(err));
    }
    const failed = results.filter((x) => !x.ok).length;
    console.log(`\n${results.length - failed}/${results.length} real-run checks passed`);
    app.exit(failed ? 1 : 0);
  }
});
