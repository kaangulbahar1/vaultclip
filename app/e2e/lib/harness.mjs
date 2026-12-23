// VaultClip uçtan uca testleri için ortak yardımcılar: geçici profil, uygulama/Edge başlatma,
// CDP bağlantısı, köprü keşfi, medya denetimi ve yeni sekme açma işlemlerini sağlar.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const repoRoot = path.resolve(here, '..', '..', '..');
export const appDir = path.join(repoRoot, 'app');
const isWindows = process.platform === 'win32';
export const ffmpegPath = path.join(appDir, 'node_modules', 'ffmpeg-static', isWindows ? 'ffmpeg.exe' : 'ffmpeg');
// A Chromium that still accepts --load-extension: Edge on Windows; elsewhere name one (branded Chrome refuses).
export const edgePath =
  process.env.VAULTCLIP_CHROMIUM || (isWindows ? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' : '');

const BRIDGE_PORTS = [47821, 38421, 29421];
// The bridge only answers extension origins (chunk 01); tests call it the way the extension does.
export const EXTENSION_ORIGIN_HEADERS = { Origin: 'chrome-extension://vaultclip-e2e' };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function spawnLogged(exe, args, extraEnv) {
  const logs = [];
  const options = { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] };
  if (extraEnv) options.env = { ...process.env, ...extraEnv };
  const proc = spawn(exe, args, options);
  proc.stdout.on('data', (chunk) => logs.push(chunk.toString('utf-8')));
  proc.stderr.on('data', (chunk) => logs.push(chunk.toString('utf-8')));
  proc.on('error', (err) => logs.push(`[spawn hata] ${err.message}\n`));
  return { proc, logs };
}

// Every run keeps its files under one root in %TEMP%: the app profile, downloads, the Edge profile
// and a private temp dir for Edge. The app itself runs with the real TEMP, like on a user's machine
// (a private TEMP for the app made timing-sensitive UI tests fail on the packaged build, D-020), so
// what it leaves there (yt-dlp.exe's PyInstaller unpack dirs _MEI*, the Portable exe's unpack dir)
// is removed by assertNoTempGrowth when it was created during the run (VC-051).
const ROOT_PREFIX = 'vaultclip-e2e-';
const OWNER_FILE = 'owner.pid';
// vaultclip-e2e-<name>-<pid>-<ms> (this harness) and the two older forms: <name>-<ms> and
// mkdtemp's 6 random characters (tests/e2e/real-run.cjs). Nothing else is ever swept.
const CURRENT_ROOT_NAME = /^vaultclip-e2e-[a-z][a-z-]*-\d+-\d{13}$/;
const LEGACY_ROOT_NAME = /^vaultclip-e2e-(?:[a-z][a-z-]*-\d{13}|[A-Za-z0-9]{6})$/;

function readOwner(dir) {
  try {
    const text = fs.readFileSync(path.join(dir, OWNER_FILE), 'utf-8').trim();
    return /^\d+$/.test(text) ? Number(text) : null;
  } catch {
    return null;
  }
}
const liveRoots = new Set();

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

// Processes that were just stopped (Edge, Electron helpers, the Portable stub deleting its own
// unpack dir) can keep files open for a while (over 30 s seen with a force-killed Portable app),
// and Node 26's native rmSync gives up on EPERM without retrying, so retry here for up to 120 s.
function removeDir(dir, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch (err) {
      if (Date.now() >= deadline) throw err;
      Atomics.wait(pause, 0, 0, 500);
    }
  }
}

// Roots left by runs that died before their cleanup (test timeout, crash, Ctrl+C). A root is
// stale when the process that made it is gone; roots from older harness versions (no owner file)
// only when they are older than 6 hours, so a run of an older checkout in parallel is not hit.
export function sweepStaleRoots() {
  const tmp = os.tmpdir();
  const removed = [];
  for (const name of fs.readdirSync(tmp)) {
    const current = CURRENT_ROOT_NAME.test(name);
    const legacy = !current && LEGACY_ROOT_NAME.test(name);
    if (!current && !legacy) continue;
    const dir = path.join(tmp, name);
    if (liveRoots.has(dir)) continue;
    let st;
    try {
      st = fs.lstatSync(dir);
    } catch {
      continue;
    }
    if (!st.isDirectory() || st.isSymbolicLink()) continue;
    let stale = false;
    if (current) {
      // Unreadable or malformed owner file: unknown owner, keep it.
      const owner = readOwner(dir);
      stale = owner !== null && owner !== process.pid && !pidAlive(owner);
    } else {
      // Older runs: only with their known layout (ud/ from the harness, userData/ from real-run.cjs).
      const known = ['ud', 'userData'].some((sub) => fs.existsSync(path.join(dir, sub)));
      stale = known && Date.now() - st.mtimeMs > 6 * 60 * 60 * 1000;
    }
    if (!stale) continue;
    try {
      removeDir(dir, 2000);
      removed.push(name);
    } catch {
      // still locked by a process that has not exited yet; the next run tries again
    }
  }
  return removed;
}

// The Portable exe unpacks the app into its own NSIS plugin dir per launch,
// %TEMP%\ns<random>.tmp\app\ (VC-054); up to 1.2.1 into %TEMP%\<27 letters/digits>\. VaultClip.exe inside.
const PORTABLE_UNPACK_NAME = /^[A-Za-z0-9]{27}$/;
const PORTABLE_PLUGIN_DIR = /^ns[A-Za-z0-9]{1,12}\.tmp$/;

function isRunLeftover(name) {
  if (name.startsWith('_MEI')) return true;
  if (PORTABLE_PLUGIN_DIR.test(name)) return fs.existsSync(path.join(os.tmpdir(), name, 'app', 'VaultClip.exe'));
  return PORTABLE_UNPACK_NAME.test(name) && fs.existsSync(path.join(os.tmpdir(), name, 'VaultClip.exe'));
}

// Names (top level only, never recursive: TEMP can hold hundreds of thousands of files) of the
// things an e2e run can leave in the real temp dir, and when the snapshot was taken.
export function tempSnapshot() {
  const names = new Set(
    fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith(ROOT_PREFIX) || isRunLeftover(name))
  );
  names.takenAt = Date.now();
  return names;
}

// Call after every process of the run has stopped. Removes _MEI* and Portable unpack dirs created
// since `before` (yt-dlp or the Portable stub killed before their own cleanup), then fails when the
// real temp dir still gained a run root or such a dir. Roots of another live process (a parallel
// run) are not ours and are ignored.
export function assertNoTempGrowth(before) {
  const tmp = os.tmpdir();
  const since = (before.takenAt || 0) - 2000;
  for (const name of tempSnapshot()) {
    if (before.has(name) || !isRunLeftover(name)) continue;
    const dir = path.join(tmp, name);
    try {
      const st = fs.lstatSync(dir);
      if (!st.isDirectory() || st.isSymbolicLink() || st.birthtimeMs < since) continue;
      // A killed Portable stub's VaultClip.exe (250 MB) stays locked for a while after the process is gone
      // (seen: > 15 s, deletable a minute later), and its unpack dir is not fully removed even after a
      // normal close (QA 1.2.1 F4, VC-054). _MEI dirs free up within seconds.
      removeDir(dir, name.startsWith('_MEI') ? 15000 : 60000);
    } catch {
      // still locked: reported below
    }
  }
  const grown = [...tempSnapshot()].filter((name) => {
    if (before.has(name)) return false;
    if (!name.startsWith(ROOT_PREFIX)) return true;
    const owner = readOwner(path.join(tmp, name));
    return owner === null || owner === process.pid || !pidAlive(owner);
  });
  if (grown.length > 0) {
    throw new Error(`E2E çalıştırması %TEMP% içinde iz bıraktı (${tmp}): ${grown.join(', ')}`);
  }
}

// `extraSettings` seeds settings.json like a user who chose them earlier (e.g. a cookies.txt path:
// the app only takes new paths from its own file dialogs, D-030).
export function makeTempProfile(name, extraSettings = {}) {
  const root = path.join(os.tmpdir(), `${ROOT_PREFIX}${name}-${process.pid}-${Date.now()}`);
  const userData = path.join(root, 'ud');
  const downloadRoot = path.join(root, 'dl');
  const tempDir = path.join(root, 'tmp');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(downloadRoot, { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });
  fs.writeFileSync(path.join(root, OWNER_FILE), String(process.pid), 'utf-8');
  liveRoots.add(root);

  const settings = {
    downloadRoot,
    // The app follows the system language on a first start; the tests read Turkish texts.
    language: 'tr',
    notifyOnComplete: false,
    minimizeToTray: false,
    launchAtStartup: false,
    ...(typeof extraSettings === 'function' ? extraSettings(root) : extraSettings)
  };
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify(settings, null, 2), 'utf-8');
  return { root, userData, downloadRoot, tempDir };
}

// Removes a profile's root. Call it after every process that used the root has been stopped.
// Throws (listing what is left) when the root cannot be removed, so a leak fails the run.
export function cleanupProfile(profile) {
  if (!profile || !profile.root) return;
  try {
    removeDir(profile.root);
  } catch {
    // reported below with what is left
  }
  if (fs.existsSync(profile.root)) {
    let left = [];
    try {
      left = fs.readdirSync(profile.root);
    } catch {
      // yoksay
    }
    throw new Error(`Geçici profil silinemedi: ${profile.root} (kalan: ${left.join(', ') || '?'})`);
  }
  liveRoots.delete(profile.root);
}

// Last resort when the test process exits without reaching its `after` hooks.
process.on('exit', () => {
  for (const root of liveRoots) {
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch {
      // yoksay
    }
  }
});

// The run root's private temp dir for a path inside a root (used for Edge's profile).
function tempEnvFor(dir) {
  if (!dir) return null;
  for (const root of liveRoots) {
    const rel = path.relative(root, dir);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      const tempDir = path.join(root, 'tmp');
      fs.mkdirSync(tempDir, { recursive: true });
      return { TEMP: tempDir, TMP: tempDir };
    }
  }
  return null;
}

// Electron 45 downloads its binary lazily (on first require), not in postinstall, so a fresh
// `npm ci` has no dist/electron.exe yet. Install it once before launching the dev build.
function ensureElectronBinary() {
  const dist = path.join(appDir, 'node_modules', 'electron', 'dist');
  const exe =
    process.platform === 'darwin'
      ? path.join(dist, 'Electron.app', 'Contents', 'MacOS', 'Electron')
      : path.join(dist, isWindows ? 'electron.exe' : 'electron');
  if (!fs.existsSync(exe)) {
    spawnSync(process.execPath, [path.join(appDir, 'node_modules', 'electron', 'install.js')], { stdio: 'inherit' });
  }
  return exe;
}

export function launchApp({ userData, cdpPort, env } = {}) {
  const packagedExe = process.env.VAULTCLIP_EXE;
  const exe = packagedExe ? packagedExe : ensureElectronBinary();
  const args = packagedExe ? [] : [appDir];
  if (userData) args.push(`--user-data-dir=${userData}`);
  if (cdpPort !== undefined && cdpPort !== null) args.push(`--remote-debugging-port=${cdpPort}`);
  return spawnLogged(exe, args, env);
}

// yt-dlp.exe processes whose exe lives under `dir` (a test profile's bin folder): [{ pid, ppid, cmd }].
// Each run is two of them (PyInstaller: the started exe and the program it unpacked; VC-065).
export function ytDlpProcessesUnder(dir, { timeoutMs = 30000 } = {}) {
  if (!isWindows) {
    const ps = spawnSync('ps', ['-axww', '-o', 'pid=,ppid=,command='], { encoding: 'utf-8', timeout: Math.max(1000, timeoutMs) });
    if (ps.status !== 0) throw new Error(`süreç listesi okunamadı: ${ps.error ? ps.error.message : ps.stderr}`);
    const under = path.resolve(dir) + path.sep;
    return ps.stdout
      .split('\n')
      .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
      .filter((m) => m && m[3].includes(under) && /yt-dlp/.test(m[3]))
      .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), cmd: m[3] }));
  }
  const res = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8; @(Get-CimInstance Win32_Process -Filter \"Name='yt-dlp.exe'\" | Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine) | ConvertTo-Json -Compress"
    ],
    { encoding: 'utf-8', windowsHide: true, timeout: Math.max(1000, timeoutMs) }
  );
  if (res.status !== 0) throw new Error(`süreç listesi okunamadı: ${res.error ? res.error.message : res.stderr}`);
  const text = (res.stdout || '').trim();
  if (!text) return [];
  const list = [JSON.parse(text)].flat().filter(Boolean);
  const root = path.resolve(dir).toLowerCase() + path.sep;
  return list
    .filter((p) => typeof p.ExecutablePath === 'string' && path.resolve(p.ExecutablePath).toLowerCase().startsWith(root))
    .map((p) => ({ pid: p.ProcessId, ppid: p.ParentProcessId, cmd: p.CommandLine || '' }));
}

// Stops a process and everything it started. On Windows the whole tree is killed while the parent
// is still alive: killing only the parent (the old proc.kill()) left yt-dlp running as an orphan
// that held its files open, and with the Portable exe the parent is only the self-extracting stub.
// closeWindow (a Cdp connected to the app window): first close the window like a user would, so
// the app quits normally and the Portable stub runs its own exit code (it deletes its ~250 MB unpack
// dir, measured 1-15 s); force-kill the tree if that has not happened after 30 s.
// Returns { graceful } (true when the window close ended it); throws if the process survives.
export async function stopApp(proc, { closeWindow = null, finalWaitMs = 30000 } = {}) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return { graceful: false };
  const exited = new Promise((resolve) => proc.once('exit', resolve));
  const waitExit = (ms) =>
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), ms);
      exited.then(() => {
        clearTimeout(timer);
        resolve(true);
      });
    });
  const taskkill = (args) =>
    new Promise((resolve) => {
      let out = '';
      const killer = spawn('taskkill', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      killer.stdout.on('data', (d) => (out += d));
      killer.stderr.on('data', (d) => (out += d));
      killer.once('exit', (code) => resolve({ code, out: out.trim() }));
      killer.once('error', (err) => resolve({ code: -1, out: err.message }));
    });

  if (closeWindow) {
    // The connection drops as the window closes, so the evaluate itself usually fails.
    await closeWindow.evaluate('window.close(), true').catch(() => {});
    if (await waitExit(30000)) return { graceful: true };
  }

  let detail = '';
  if (process.platform === 'win32') {
    const res = await taskkill(['/PID', String(proc.pid), '/T', '/F']);
    detail = `taskkill ${res.code}: ${res.out}`;
  } else {
    try {
      proc.kill();
    } catch {
      // yoksay
    }
    if (await waitExit(5000)) return { graceful: false };
    try {
      proc.kill('SIGKILL');
    } catch {
      // yoksay
    }
  }
  // A killed browser main process can stay in "terminating" for a long time (seen with Edge on the
  // dev machine: 10-90 s while taskkill already reports "no running instance"), so wait longer.
  if (await waitExit(finalWaitMs)) return { graceful: false };
  throw new Error(`Süreç durdurulamadı (pid ${proc.pid}). ${detail}`);
}

// Stops a headless Edge started by startEdge: asks it to close over CDP (Browser.close, a normal
// shutdown that ends all its processes), then falls back to stopApp's tree kill.
export async function stopEdge(edge, port) {
  if (!edge || !edge.proc || edge.proc.exitCode !== null) return;
  const exited = new Promise((resolve) => edge.proc.once('exit', () => resolve(true)));
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) });
    const { webSocketDebuggerUrl } = await res.json();
    const browser = await Cdp.connectUrl(webSocketDebuggerUrl);
    await browser.send('Browser.close').catch(() => {});
    browser.close();
    let timer;
    const closed = await Promise.race([exited, new Promise((r) => (timer = setTimeout(() => r(false), 30000)))]);
    clearTimeout(timer);
    if (closed) return;
  } catch {
    // CDP not reachable: kill below
  }
  await stopApp(edge.proc, { finalWaitMs: 120000 });
}

export async function findBridge(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    for (const port of BRIDGE_PORTS) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`, {
          headers: EXTENSION_ORIGIN_HEADERS,
          signal: AbortSignal.timeout(1000)
        });
        if (!res.ok) continue;
        const health = await res.json();
        if (health && health.app === 'VaultClip') {
          return { base: `http://127.0.0.1:${port}`, health };
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }
    if (Date.now() >= deadline) break;
    await delay(300);
  }
  throw new Error(
    `VaultClip köprüsü bulunamadı (${BRIDGE_PORTS.join(', ')}). Son hata: ${lastError || 'yok'}`
  );
}

export async function waitFor(fn, { timeoutMs = 30000, intervalMs = 250, label = 'koşul' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (true) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      if (err && err.fatal) throw err;
      lastError = err;
    }
    if (Date.now() >= deadline) {
      const detail = lastError ? ` (son hata: ${lastError.message || String(lastError)})` : '';
      throw new Error(`Zaman aşımı: ${label} (${timeoutMs} ms)${detail}`);
    }
    await delay(intervalMs);
  }
}

export class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
    ws.addEventListener('message', (event) => this.handleMessageEvent(event));
    ws.addEventListener('close', () => this.handleClose(new Error('CDP bağlantısı kapandı')));
    ws.addEventListener('error', () => this.handleClose(new Error('CDP WebSocket hatası')));
  }

  static async connectUrl(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const cleanup = () => {
        ws.removeEventListener('open', onOpen);
        ws.removeEventListener('error', onError);
      };
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error(`CDP WebSocket açılamadı: ${wsUrl}`));
      };
      ws.addEventListener('open', onOpen);
      ws.addEventListener('error', onError);
    });
    return new Cdp(ws);
  }

  static async connectPage(port, predicate) {
    const matches =
      typeof predicate === 'function'
        ? predicate
        : (target) =>
            target &&
            target.type === 'page' &&
            typeof target.url === 'string' &&
            (predicate ? target.url.includes(String(predicate)) : target.url.includes('index.html'));

    const target = await waitFor(
      async () => {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
            signal: AbortSignal.timeout(1000)
          });
          if (!res.ok) return null;
          const list = await res.json();
          if (!Array.isArray(list)) return null;
          return list.find(matches) || null;
        } catch {
          return null;
        }
      },
      { timeoutMs: 60000, intervalMs: 250, label: `CDP page hedefi (port ${port})` }
    );

    if (!target.webSocketDebuggerUrl) {
      throw new Error(`CDP hedefinde webSocketDebuggerUrl yok: ${JSON.stringify(target)}`);
    }
    return Cdp.connectUrl(target.webSocketDebuggerUrl);
  }

  handleMessageEvent(event) {
    const data = event.data;
    if (typeof data === 'string') {
      this.handleRaw(data);
      return;
    }
    if (data && typeof data.text === 'function') {
      void data.text().then((text) => this.handleRaw(text));
      return;
    }
    if (data instanceof ArrayBuffer) {
      this.handleRaw(Buffer.from(data).toString('utf-8'));
      return;
    }
    if (ArrayBuffer.isView(data)) {
      this.handleRaw(Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf-8'));
      return;
    }
    this.handleRaw(String(data));
  }

  handleRaw(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg && typeof msg.id !== 'number' && typeof msg.method === 'string') {
      for (const listener of this.eventListeners || []) {
        try {
          listener(msg.method, msg.params || {});
        } catch {
          // dinleyici hatası bağlantıyı bozmasın
        }
      }
      return;
    }
    if (!msg || typeof msg.id !== 'number') return;
    const pending = this.pending.get(msg.id);
    if (!pending) return;
    this.pending.delete(msg.id);
    if (msg.error) {
      pending.reject(new Error(`CDP hatası: ${msg.error.message || JSON.stringify(msg.error)}`));
    } else {
      pending.resolve(msg.result);
    }
  }

  // CDP olaylarını dinle (ör. Fetch.requestPaused). Dinleyiciyi kaldıran bir işlev döner.
  onEvent(listener) {
    if (!this.eventListeners) this.eventListeners = [];
    this.eventListeners.push(listener);
    return () => {
      this.eventListeners = this.eventListeners.filter((l) => l !== listener);
    };
  }

  handleClose(err) {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pending.values()) pending.reject(err);
    this.pending.clear();
  }

  send(method, params = {}) {
    if (this.closed || this.ws.readyState !== 1) {
      return Promise.reject(new Error(`CDP bağlantısı kapalı (${method})`));
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP isteği zaman aşımı: ${method}`));
      }, 60000);
      const wrap = (fn) => (value) => {
        clearTimeout(timer);
        fn(value);
      };
      this.pending.set(id, { resolve: wrap(resolve), reject: wrap(reject) });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res && res.exceptionDetails) {
      const details = res.exceptionDetails;
      const desc =
        details.exception?.description ||
        details.exception?.value ||
        details.text ||
        'bilinmeyen hata';
      throw new Error(`CDP evaluate istisnası: ${desc}`);
    }
    return res?.result?.value;
  }

  close() {
    this.handleClose(new Error('CDP bağlantısı kapatıldı'));
    try {
      this.ws.close();
    } catch {
      // yoksay
    }
  }
}

export function probeMedia(file) {
  const res = spawnSync(ffmpegPath, ['-hide_banner', '-i', file], {
    encoding: 'utf-8',
    windowsHide: true
  });
  const raw = `${res.stdout || ''}${res.stderr || ''}`;
  return {
    h264: raw.includes('Video: h264'),
    audio: raw.includes('Audio:'),
    raw
  };
}

export async function typeAndSubmit(cdp, url) {
  await cdp.evaluate(`(() => {
    const el = document.querySelector('textarea.textarea-url');
    if (!el) throw new Error('textarea.textarea-url bulunamadı');
    el.focus();
    el.select();
    return true;
  })()`);
  await cdp.send('Input.insertText', { text: url });
  await waitFor(
    async () => {
      const enabled = await cdp.evaluate(`(() => {
        const btn = document.querySelector('form.paste-box button[type=submit]');
        return Boolean(btn && !btn.disabled);
      })()`);
      return enabled === true;
    },
    { timeoutMs: 5000, intervalMs: 100, label: 'indirme butonunun etkinleşmesi' }
  );
  await cdp.evaluate(`(() => {
    const btn = document.querySelector('form.paste-box button[type=submit]');
    if (!btn) throw new Error('form.paste-box button[type=submit] bulunamadı');
    btn.click();
    return true;
  })()`);
}

export async function clickButtonByText(cdp, rootSelector, text) {
  const clicked = await cdp.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(rootSelector)});
    if (!root) return false;
    const buttons = Array.from(root.querySelectorAll('button'));
    const target = buttons.find((btn) => (btn.innerText || '').trim().startsWith(${JSON.stringify(text)}));
    if (!target) return false;
    target.click();
    return true;
  })()`);
  if (clicked !== true) {
    throw new Error(`Düğme bulunamadı: ${rootSelector} içinde "${text}"`);
  }
}

export async function screenshot(cdp, filePath) {
  const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
  if (!res || typeof res.data !== 'string') {
    throw new Error('Page.captureScreenshot verisi alınamadı');
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  return filePath;
}

export async function waitJob(cdp, url, { timeoutMs = 300000 } = {}) {
  const activeStatuses = new Set(['queued', 'fetching_info', 'downloading', 'organizing']);
  return waitFor(
    async () => {
      const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
      if (!Array.isArray(jobs)) return null;
      const job = jobs.find((j) => j && j.url === url);
      if (!job) return null;
      if (activeStatuses.has(job.status)) return null;
      return job;
    },
    { timeoutMs, intervalMs: 500, label: `iş durumunun tamamlanması: ${url}` }
  );
}

// lang: the browser UI language, which the extension's texts follow (chrome.i18n, VC-002).
export function startEdge({ extensionDir, profileDir, port, lang = 'tr' }) {
  fs.mkdirSync(profileDir, { recursive: true });
  const args = [
    '--headless=new',
    `--lang=${lang}`,
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    // Background services (component updates, sync, telemetry) made a headless Edge take 40-50 s to
    // exit; the tests need none of them.
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--no-default-browser-check',
    '--window-size=1280,900',
    '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0',
    `--disable-extensions-except=${extensionDir}`,
    `--load-extension=${extensionDir}`,
    'about:blank'
  ];
  return spawnLogged(edgePath, args, tempEnvFor(profileDir) || undefined);
}

export async function findExtensionId(port) {
  return waitFor(
    async () => {
      let list;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
          signal: AbortSignal.timeout(1000)
        });
        if (!res.ok) return null;
        list = await res.json();
      } catch {
        return null;
      }
      if (!Array.isArray(list)) return null;
      const workers = list.filter(
        (t) =>
          t &&
          t.type === 'service_worker' &&
          typeof t.url === 'string' &&
          t.url.startsWith('chrome-extension://')
      );
      for (const worker of workers) {
        const match = worker.url.match(/^chrome-extension:\/\/([^/]+)\//);
        if (!match || !worker.webSocketDebuggerUrl) continue;
        let cdp = null;
        try {
          cdp = await Cdp.connectUrl(worker.webSocketDebuggerUrl);
          const name = await cdp.evaluate(
            // The manifest name is a __MSG_extName__ key since the extension is localized (VC-002).
            `chrome.i18n.getMessage('extName') || chrome.runtime.getManifest().name`
          );
          if (typeof name === 'string' && name.startsWith('VaultClip')) {
            return match[1];
          }
        } catch {
          // başka bir servis çalışanı ya da geçici hata; sıradakini dene
        } finally {
          if (cdp) cdp.close();
        }
      }
      return null;
    },
    { timeoutMs: 30000, intervalMs: 500, label: 'VaultClip eklenti servis çalışanı' }
  );
}

export async function openTab(port, url) {
  const res = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, {
    method: 'PUT',
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    throw new Error(`Yeni sekme açılamadı (${res.status}): ${url}`);
  }
  const target = await res.json();
  if (!target || !target.webSocketDebuggerUrl) {
    throw new Error(`Yeni sekme hedefinde webSocketDebuggerUrl yok: ${JSON.stringify(target)}`);
  }
  return Cdp.connectUrl(target.webSocketDebuggerUrl);
}
