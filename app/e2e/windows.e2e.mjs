// What only Windows has: the PyInstaller exe that unpacks itself into %TEMP%, process trees that outlive
// their parent, and the login entry in the registry. Part of the local release gate on a Windows machine.
import { describe as group, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { assertNoTempGrowth, Cdp, cleanupProfile, launchApp, makeTempProfile, stopApp, tempSnapshot, waitFor, waitJob, ytDlpProcessesUnder } from './lib/harness.mjs';

const require = createRequire(import.meta.url);
const describe = (name, body) => group(name, { skip: process.platform === 'win32' ? false : 'yalnız Windows' }, body);

const X_URL = 'https://x.com/CAF_Online/status/1349365911120195585';
const TIKTOK_URL = 'https://www.tiktok.com/@khaby.lame/video/7255327059302419738';
const ACTIVE_STATUSES = ['queued', 'fetching_info', 'downloading', 'organizing'];

const ready = (cdp) => waitFor(() => cdp.evaluate(`Boolean(document.querySelector('.sidebar'))`), { timeoutMs: 15000, intervalMs: 100, label: 'pencerenin hazır olması' });
const save = (cdp, url) => cdp.evaluate(`window.vaultclip.enqueue({ url: ${JSON.stringify(url)} })`);

describe('Bilgisayar açılışı', () => {
  let profile;
  let appProc;
  let cdp;
  before(async () => {
    profile = makeTempProfile('login');
    appProc = launchApp({ userData: profile.userData, cdpPort: 39308 }).proc;
    cdp = await Cdp.connectPage(39308, (t) => t.type === 'page' && t.url.includes('index.html'));
    await ready(cdp);
  });
  after(async () => {
    cdp?.close();
    if (appProc) await stopApp(appProc);
    cleanupProfile(profile);
  });

  // Windows login entry (HKCU\...\Run). The Portable used to register its unpacked copy in %TEMP%,
  // which is deleted when the app closes, so nothing started at login (D-031).
  test('Bilgisayar açılışında başlat: giriş kaydı gerçek bir exe gösterir, kapatınca silinir', async (t) => {
    const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run';
    // .NET registry API through PowerShell: Unicode-safe (JSON as UTF-8) and a failed read throws.
    const ps = (script, env = {}) => {
      const res = spawnSync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; ${script}`],
        { encoding: 'utf-8', windowsHide: true, env: { ...process.env, ...env } }
      );
      if (res.status !== 0) throw new Error(`PowerShell kayıt komutu başarısız (${res.status}): ${res.stderr}`);
      return res.stdout;
    };
    const readRun = () => {
      const out = ps(
        `$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${RUN}'); $o=@{}; if ($k) { foreach ($n in $k.GetValueNames()) { $o[$n]=[string]$k.GetValue($n) } }; ConvertTo-Json -Compress -InputObject $o`
      );
      return new Map(Object.entries(JSON.parse(out.trim() || '{}')));
    };
    // The value name goes in as data (an env var), never into the PowerShell source.
    const deleteValue = (name) =>
      ps(`$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${RUN}', $true); $k.DeleteValue($env:VC_RUN_NAME, $false)`, {
        VC_RUN_NAME: name
      });

    // The exe Electron registers: the Portable stub itself, else the running exe.
    const expectedExe = path.resolve(process.env.VAULTCLIP_EXE || require('electron'));
    const exeOf = (data) => path.resolve((data.match(/^"([^"]+)"/) || [null, data.split(' ')[0]])[1]);
    const isExpected = (data) => exeOf(data).toLowerCase() === expectedExe.toLowerCase();
    // Only used to refuse to run: any entry that could belong to a VaultClip or Electron copy.
    const isOurs = (name, data) =>
      /vaultclip|^electron\.app\./i.test(name) || /vaultclip/i.test(data) || data.toLowerCase().includes(expectedExe.toLowerCase());
    const before = readRun();
    const existing = [...before].filter(([name, data]) => isOurs(name, data));
    if (existing.length > 0) {
      // A real VaultClip install may own this entry (same AppUserModelId): never overwrite or delete it.
      t.skip(`zaten bir VaultClip/Electron Run kaydı var, dokunulmadı: ${existing.map(([n]) => n).join(', ')}`);
      return;
    }
    let created = null;
    try {
      await cdp.evaluate(`window.vaultclip.updateSettings({ launchAtStartup: true })`);
      const entry = await waitFor(
        () => {
          // Ownership: a new value whose exe is exactly the one this app registers.
          const hit = [...readRun()].find(([name, data]) => !before.has(name) && isExpected(data));
          return hit || null;
        },
        { timeoutMs: 5000, intervalMs: 200, label: 'Run kaydı' }
      );
      created = entry[0];
      const data = entry[1];
      const exe = exeOf(data);
      assert.ok(fs.existsSync(exe), `Run kaydındaki exe yok: ${data}`);
      const relToTemp = path.relative(path.resolve(os.tmpdir()).toLowerCase(), exe.toLowerCase());
      assert.ok(
        relToTemp === '..' || relToTemp.startsWith(`..${path.sep}`) || path.isAbsolute(relToTemp),
        `Run kaydı %TEMP% içini gösteriyor: ${data}`
      );
      await cdp.evaluate(`window.vaultclip.updateSettings({ launchAtStartup: false })`);
      await waitFor(() => !readRun().has(created), { timeoutMs: 5000, intervalMs: 200, label: 'Run kaydının silinmesi' });
    } finally {
      await cdp.evaluate(`window.vaultclip.updateSettings({ launchAtStartup: false })`).catch(() => {});
      // Only the value this test created, and only when it is still there.
      const now = created ? readRun().get(created) : undefined;
      if (now !== undefined && isExpected(now)) {
        deleteValue(created);
        assert.ok(!readRun().has(created), `test kendi Run kaydını silemedi: ${created}`);
      }
    }
  });
});

describe('Eski motorla ilk açılış', () => {
  let profile;
  let appProc;
  let cdp;

  let tempBefore;

  before(async () => {
    tempBefore = tempSnapshot();
    profile = makeTempProfile('oldengine');
    const exePath = path.join(profile.userData, 'bin', 'yt-dlp.exe');
    fs.mkdirSync(path.dirname(exePath), { recursive: true });
    const res = await fetch(
      'https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.06/yt-dlp.exe',
      { redirect: 'follow' }
    );
    if (!res.ok) {
      throw new Error(`yt-dlp 2026.12.06 indirilemedi: ${res.status} ${res.statusText}`);
    }
    fs.writeFileSync(exePath, Buffer.from(await res.arrayBuffer()));

    const launched = launchApp({ userData: profile.userData, cdpPort: 39303 });
    appProc = launched.proc;
    cdp = await Cdp.connectPage(
      39303,
      (target) =>
        target.type === 'page' &&
        typeof target.url === 'string' &&
        target.url.includes('index.html')
    );
  });

  after(async () => {
    try {
      if (cdp) cdp.close();
    } catch {
      // yoksay
    }
    try {
      if (appProc) await stopApp(appProc);
    } catch {
      // yoksay
    }
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  test('Motor güncellenirken ilk TikTok indirmesi bilgiyi kaybetmez', async () => {
    await ready(cdp);
    await save(cdp, TIKTOK_URL);
    const job = await waitJob(cdp, TIKTOK_URL, { timeoutMs: 300000 });
    assert.equal(job.status, 'completed', `iş tamamlanmadı: ${job.error || job.status}`);

    const library = await cdp.evaluate('window.vaultclip.getLibrary()');
    const item = library.find((x) => x && x.url === TIKTOK_URL);
    assert.ok(item, 'TikTok kaydı kütüphanede yok');
    const expectedDir = path.join(profile.downloadRoot, 'TikTok', '@khaby.lame', '2023-07');
    assert.equal(
      path.dirname(item.filePath),
      expectedDir,
      `dosya beklenmeyen klasörde: ${item.filePath}`
    );
    assert.ok(fs.existsSync(item.filePath), `dosya yok: ${item.filePath}`);
    assert.equal(
      item.creatorHandle,
      '@khaby.lame',
      `creatorHandle beklenen değil: ${item.creatorHandle}`
    );
  });
});

// VC-053: yt-dlp.exe (PyInstaller) unpacks into a _MEI* folder of ~30 MB per run. The app runs it
// with <userData>/tmp as its temp dir, so nothing lands in the user's %TEMP%: not on an idle start
// (version check, self-update), not when the app is killed mid-download; and the next start removes
// what the killed run left. This suite counts %TEMP% *before* the harness's own cleanup runs.
function newUnpackDirsInTemp(sinceMs) {
  const tmp = os.tmpdir();
  return fs.readdirSync(tmp).filter((name) => {
    if (!name.startsWith('_MEI')) return false;
    try {
      const st = fs.lstatSync(path.join(tmp, name));
      return st.isDirectory() && st.birthtimeMs >= sinceMs - 2000;
    } catch {
      return false;
    }
  });
}

function unpackDirsIn(dir) {
  try {
    return fs.readdirSync(dir).filter((name) => /^_MEI[0-9a-fA-F]+$/.test(name));
  } catch {
    return [];
  }
}

describe('VC-053: yt-dlp %TEMP% içine iz bırakmaz', () => {
  let profile;
  let appProc = null;
  let cdp = null;
  let tempBefore;
  let startedAt;
  let killedDirs = [];
  const ytTemp = () => path.join(profile.userData, 'tmp');

  async function launch(port) {
    const launched = launchApp({ userData: profile.userData, cdpPort: port });
    appProc = launched.proc;
    cdp = await Cdp.connectPage(
      port,
      (target) => target.type === 'page' && typeof target.url === 'string' && target.url.includes('index.html')
    );
    await ready(cdp);
  }

  before(async () => {
    tempBefore = tempSnapshot();
    startedAt = Date.now();
    profile = makeTempProfile('meitemp');
    const exePath = path.join(profile.userData, 'bin', 'yt-dlp.exe');
    fs.mkdirSync(path.dirname(exePath), { recursive: true });
    const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', {
      redirect: 'follow'
    });
    if (!res.ok) throw new Error(`yt-dlp indirilemedi: ${res.status} ${res.statusText}`);
    fs.writeFileSync(exePath, Buffer.from(await res.arrayBuffer()));
    // A leftover of an earlier session that was killed: the first start must remove it.
    fs.mkdirSync(path.join(profile.userData, 'tmp', '_MEI99999'), { recursive: true });
    fs.writeFileSync(path.join(profile.userData, 'tmp', '_MEI99999', 'python313.dll'), 'x');
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    fs.utimesSync(path.join(profile.userData, 'tmp', '_MEI99999'), hourAgo, hourAgo);
  });

  after(async () => {
    try {
      if (cdp) cdp.close();
    } catch {
      // yoksay
    }
    try {
      if (appProc) await stopApp(appProc);
    } catch {
      // yoksay
    }
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  test('Boşta açılış: sürüm görünür, eski _MEI silinir, %TEMP% temiz', async () => {
    await launch(39304);
    await waitFor(() => !fs.existsSync(path.join(ytTemp(), '_MEI99999')) && !fs.existsSync(path.join(ytTemp(), '_MEI99999.del')), {
      timeoutMs: 10000,
      intervalMs: 250,
      label: 'önceki oturumdan kalan _MEI99999 klasörünün silinmesi'
    });

    const status = await waitFor(
      async () => {
        const s = await cdp.evaluate('window.vaultclip.getEngineStatus()');
        return s && s.ytDlpVersion ? s : null;
      },
      { timeoutMs: 70000, intervalMs: 1000, label: 'yt-dlp sürümünün okunması' }
    );
    assert.match(status.ytDlpVersion, /^\d{4}\.\d{2}\.\d{2}/, `beklenmeyen sürüm: ${status.ytDlpVersion}`);

    // Settings shows it (the renderer asks again until the first --version run is done).
    await cdp.evaluate(`document.querySelector('[data-testid=nav-settings]').click()`);
    await waitFor(
      () => cdp.evaluate(`document.body.innerText.includes(${JSON.stringify(`v${status.ytDlpVersion}`)})`),
      { timeoutMs: 15000, intervalMs: 500, label: 'Ayarlar ekranında yt-dlp sürümü' }
    );

    // Let the start-up runs (--version, -U) finish, then count without any cleanup by the harness.
    await new Promise((r) => setTimeout(r, 8000));
    assert.deepEqual(newUnpackDirsInTemp(startedAt), [], 'boşta açılış %TEMP% içine _MEI bıraktı');
  });

  test('İndirme sırasında öldürülen uygulama %TEMP% içine _MEI bırakmaz; sonraki açılış temizler', async () => {
    const existing = new Set(unpackDirsIn(ytTemp()));
    await save(cdp, X_URL);
    // Wait until a yt-dlp run of this job is under way (metadata or download; its own unpack folder in
    // the app's temp dir exists only while it runs). The X video downloads in a second or two, so
    // waiting for the download phase alone would usually miss it.
    let last = null;
    try {
      await waitFor(
        async () => {
          const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
          const job = Array.isArray(jobs) ? jobs.find((j) => j && j.url === X_URL) : null;
          killedDirs = unpackDirsIn(ytTemp()).filter((name) => !existing.has(name));
          last = { status: job && job.status, error: job && job.error, dirs: unpackDirsIn(ytTemp()) };
          return job && ACTIVE_STATUSES.includes(job.status) && killedDirs.length > 0;
        },
        { timeoutMs: 90000, intervalMs: 100, label: 'indirme sırasında çalışan yt-dlp ve uygulama temp klasöründe yeni _MEI' }
      );
    } catch (err) {
      err.message += ` | son durum: ${JSON.stringify(last)}`;
      throw err;
    }
    try {
      cdp.close();
    } catch {
      // yoksay
    }
    cdp = null;
    await stopApp(appProc); // tree kill, like a crash or ending the task: yt-dlp cannot clean up
    appProc = null;
    await new Promise((r) => setTimeout(r, 3000));

    assert.deepEqual(newUnpackDirsInTemp(startedAt), [], 'öldürülen indirme %TEMP% içine _MEI bıraktı');
    // The killed run could not clean up: its folder is still there, so the next start has work to do.
    const survived = unpackDirsIn(ytTemp()).filter((name) => killedDirs.includes(name));
    assert.ok(survived.length > 0, `öldürülen çalıştırmanın _MEI klasörü kalmadı (${killedDirs.join(', ')})`);
    console.log(`Öldürülen çalıştırmadan kalan klasörler (uygulama temp): ${survived.join(', ')}`);

    await launch(39305);
    // Start-up sweep: at once for folders untouched for a minute, again 90 s after start. Gone means
    // deleted too, not only renamed to <name>.del.
    const gone = () =>
      survived.every((name) => !fs.existsSync(path.join(ytTemp(), name)) && !fs.existsSync(path.join(ytTemp(), `${name}.del`)));
    await waitFor(gone, {
      timeoutMs: 120000,
      intervalMs: 500,
      label: 'sonraki açılışın öldürülen çalıştırmanın _MEI klasörlerini silmesi'
    });
    assert.deepEqual(newUnpackDirsInTemp(startedAt), [], '%TEMP% içinde _MEI var');
  });
});

// VC-065: no yt-dlp outlives the app. QA 1.2.2 F1 closed the window during a metadata fetch and two
// yt-dlp.exe kept running for 8+ minutes. Deterministic and without social-site traffic: the app runs
// with a proxy that accepts connections and never answers, so every yt-dlp run hangs (the start-up
// self-update and the job's metadata fetch). The window is closed like a user would; then no yt-dlp
// whose exe is in this profile may be left.
describe('VC-065: kapanışta yt-dlp süreci kalmaz', () => {
  let profile;
  let appProc = null;
  let cdp = null;
  let tempBefore;
  let blackhole;
  // Hosts the proxy was asked to CONNECT to (api.github.com / github.com: the self-update;
  // www.youtube.com: the job's metadata run).
  const connectHosts = [];
  const held = new Set();
  const connectionsTo = (domain) => connectHosts.filter((h) => h === domain || h.endsWith(`.${domain}`)).length;

  // A test that fails before its own close must not leave its app running: the next test's start
  // would only hand over to it (single instance) and the profile could not be removed.
  async function stopLeftoverApp() {
    try {
      if (cdp) cdp.close();
    } catch {
      // yoksay
    }
    cdp = null;
    if (appProc) {
      try {
        await stopApp(appProc);
      } catch {
        // yoksay
      }
    }
    appProc = null;
  }
  const bin = () => path.join(profile.userData, 'bin');

  async function launch(port) {
    const proxy = `http://127.0.0.1:${blackhole.address().port}`;
    const launched = launchApp({
      userData: profile.userData,
      cdpPort: port,
      env: { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, ALL_PROXY: proxy, NO_PROXY: '' }
    });
    appProc = launched.proc;
    cdp = await Cdp.connectPage(
      port,
      (target) => target.type === 'page' && typeof target.url === 'string' && target.url.includes('index.html')
    );
    await ready(cdp);
  }

  // Closes the window like a user and, from that moment, gives the app 10 s to leave no yt-dlp behind.
  async function closeAndExpectNoYtDlp() {
    const requested = Date.now();
    const closing = stopApp(appProc, { closeWindow: cdp });
    let left = [];
    let goneAfterMs = null;
    for (;;) {
      const remaining = 10000 - (Date.now() - requested);
      if (remaining <= 0) break;
      left = ytDlpProcessesUnder(bin(), { timeoutMs: remaining });
      const at = Date.now() - requested;
      if (left.length === 0 && at <= 10000) {
        goneAfterMs = at;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    const stopped = await closing;
    cdp = null;
    appProc = null;
    assert.equal(stopped.graceful, true, 'uygulama pencere kapanınca kendisi çıkmalı (zorla kapatma değil)');
    assert.ok(goneAfterMs !== null && goneAfterMs <= 10000, `kapatma isteğinden 10 sn sonra hâlâ yt-dlp var: ${JSON.stringify(left)}`);
    // And none came back while the app finished exiting.
    const after = ytDlpProcessesUnder(bin());
    assert.deepEqual(after, [], `uygulama çıktıktan sonra yt-dlp var: ${JSON.stringify(after)}`);
    console.log(`Kapatma isteğinden ${goneAfterMs} ms sonra profilde yt-dlp yok.`);
  }

  before(async () => {
    tempBefore = tempSnapshot();
    profile = makeTempProfile('quitkill');
    const exePath = path.join(profile.userData, 'bin', 'yt-dlp.exe');
    fs.mkdirSync(path.dirname(exePath), { recursive: true });
    const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', { redirect: 'follow' });
    if (!res.ok) throw new Error(`yt-dlp indirilemedi: ${res.status} ${res.statusText}`);
    fs.writeFileSync(exePath, Buffer.from(await res.arrayBuffer()));
    blackhole = net.createServer((socket) => {
      // Read up to the end of the request line (it can arrive in pieces), then record the host.
      let head = '';
      const onData = (chunk) => {
        head += chunk.toString('latin1');
        if (!head.includes('\n') && head.length < 4096) return;
        socket.off('data', onData);
        const m = /^CONNECT\s+([^\s:]+)/i.exec(head);
        connectHosts.push(m ? m[1].toLowerCase() : '?');
      };
      socket.on('data', onData);
      held.add(socket);
      socket.on('error', () => {});
      socket.on('close', () => held.delete(socket));
    });
    await new Promise((resolve) => blackhole.listen(0, '127.0.0.1', resolve));
  });

  after(async () => {
    try {
      if (cdp) cdp.close();
    } catch {
      // yoksay
    }
    try {
      if (appProc) await stopApp(appProc);
    } catch {
      // yoksay
    }
    // If a test failed, the orphans would lock the profile: end them so cleanup can run.
    for (const p of profile ? ytDlpProcessesUnder(bin()) : []) {
      spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true });
    }
    for (const socket of held) socket.destroy();
    if (blackhole) await new Promise((resolve) => blackhole.close(resolve));
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  test('Açılıştaki motor güncellemesi sürerken pencere kapanır: 10 sn içinde profilde hiç yt-dlp kalmaz', async () => {
    const before = connectionsTo('github.com');
    try {
      await launch(39306);
      // The start-up self-update (`yt-dlp -U`) hangs on the proxy: wait for both of its processes.
      let seen = [];
      try {
        await waitFor(
          () => {
            seen = ytDlpProcessesUnder(bin()).filter((p) => /\s-U(\s|$)/.test(p.cmd));
            return seen.length >= 2 && connectionsTo('github.com') > before;
          },
          { timeoutMs: 30000, intervalMs: 500, label: 'açılıştaki yt-dlp -U (iki süreç, vekile bağlı)' }
        );
      } catch (err) {
        err.message += ` | süreçler: ${JSON.stringify(seen)} | vekil: ${JSON.stringify(connectHosts)}`;
        throw err;
      }
      console.log(`Kapanıştan önce yt-dlp -U: ${seen.map((p) => `${p.pid}<-${p.ppid}`).join(', ')}`);
      await closeAndExpectNoYtDlp();
    } finally {
      await stopLeftoverApp();
    }
  });

  test('Bilgi alınırken pencere kapanır: 10 sn içinde profilde hiç yt-dlp kalmaz', async () => {
    try {
      await runMetadataCase();
    } finally {
      await stopLeftoverApp();
    }
  });

  async function runMetadataCase() {
    await launch(39307);
    const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    await save(cdp, url);
    // The job waits for the start-up self-update (it hangs too, until yt-dlp's own socket timeout),
    // then starts its metadata run. Wait until that run is alive with both of its processes.
    let seen = [];
    await waitFor(
      () => {
        seen = ytDlpProcessesUnder(bin()).filter((p) => p.cmd.includes('--dump-single-json'));
        return seen.length >= 2;
      },
      { timeoutMs: 150000, intervalMs: 1000, label: 'iş için çalışan yt-dlp (bilgi alma, iki süreç)' }
    );
    // The metadata run itself is held by the proxy (it asked for www.youtube.com, the self-update asks for github.com).
    await waitFor(() => connectionsTo('www.youtube.com') > 0, { timeoutMs: 15000, intervalMs: 250, label: 'bilgi alma vekile bağlandı (www.youtube.com)' });
    const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
    assert.equal(jobs.find((j) => j.url === url)?.status, 'fetching_info');
    console.log(`Kapanıştan önce yt-dlp: ${seen.map((p) => `${p.pid}<-${p.ppid}`).join(', ')}`);
    await closeAndExpectNoYtDlp();
  }
});
