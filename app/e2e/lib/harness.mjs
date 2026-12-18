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
export const ffmpegPath = path.join(appDir, 'node_modules', 'ffmpeg-static', 'ffmpeg.exe');
export const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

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

export function makeTempProfile(name) {
  const root = path.join(os.tmpdir(), `vaultclip-e2e-${name}-${Date.now()}`);
  const userData = path.join(root, 'ud');
  const downloadRoot = path.join(root, 'dl');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(downloadRoot, { recursive: true });

  const settings = {
    downloadRoot,
    notifyOnComplete: false,
    minimizeToTray: false,
    launchAtStartup: false
  };
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify(settings, null, 2), 'utf-8');
  return { root, userData, downloadRoot };
}

// Electron 45 downloads its binary lazily (on first require), not in postinstall, so a fresh
// `npm ci` has no dist/electron.exe yet. Install it once before launching the dev build.
function ensureElectronBinary() {
  const exe = path.join(appDir, 'node_modules', 'electron', 'dist', 'electron.exe');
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

export async function stopApp(proc) {
  if (!proc || proc.exitCode !== null) return;
  await new Promise((resolve) => {
    let settled = false;
    let killTimer = null;
    let safetyTimer = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (killTimer) clearTimeout(killTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
      resolve();
    };

    proc.once('exit', finish);
    try {
      proc.kill();
    } catch {
      finish();
      return;
    }

    killTimer = setTimeout(() => {
      if (proc.exitCode !== null) {
        finish();
        return;
      }
      try {
        if (process.platform === 'win32') {
          const killer = spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore'
          });
          killer.once('exit', finish);
          killer.once('error', finish);
        } else {
          try {
            proc.kill('SIGKILL');
          } catch {
            // yoksay
          }
        }
      } catch {
        finish();
      }
      if (!settled) safetyTimer = setTimeout(finish, 5000);
    }, 5000);
  });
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

export function startEdge({ extensionDir, profileDir, port }) {
  fs.mkdirSync(profileDir, { recursive: true });
  const args = [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--window-size=1280,900',
    '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0',
    `--disable-extensions-except=${extensionDir}`,
    `--load-extension=${extensionDir}`,
    'about:blank'
  ];
  return spawnLogged(edgePath, args);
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
          const name = await cdp.evaluate('chrome.runtime.getManifest().name');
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
