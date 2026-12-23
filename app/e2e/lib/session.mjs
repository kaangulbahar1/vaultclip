// What the offline suites share: one running app with its own profile, and an archive to start from.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { appDir, Cdp, cleanupProfile, launchApp, makeTempProfile, stopApp, waitFor } from './harness.mjs';
import { Ui } from './ui.mjs';

export const packaged = Boolean(process.env.VAULTCLIP_EXE);
export const FIXTURES = path.join(appDir, 'e2e', 'fixtures');
export const DAY = 86_400_000;
const isApp = (t) => t.type === 'page' && t.url.includes('index.html');
export const jobsOf = (ui) => ui.cdp.evaluate('window.vaultclip.getJobs()');
export const libraryOf = (ui) => ui.cdp.evaluate('window.vaultclip.getLibrary()');
export const settingsOf = (ui) => ui.cdp.evaluate('window.vaultclip.getSettings()');

let nextPort = 39311;

/** One running app with its own profile. */
export class Session {
  constructor(name, { settings = {}, seed, env = {}, mainPort } = {}) {
    this.mainPort = mainPort;
    this.prepare = () => this.setUp(name, settings, seed, env);
  }

  setUp(name, settings, seed, env) {
    this.profile = makeTempProfile(name, settings);
    this.trash = path.join(this.profile.root, 'trash');
    this.engineLog = path.join(this.profile.root, 'engine.log');
    this.profilesFile = path.join(this.profile.root, 'profiles.txt');
    fs.mkdirSync(this.trash);
    this.env = {
      VAULTCLIP_TEST_TRASH: this.trash,
      VAULTCLIP_TEST_ENGINE: path.join(FIXTURES, 'fake-engine.cjs'),
      VAULTCLIP_TEST_ENGINE_LOG: this.engineLog,
      VAULTCLIP_TEST_PROFILES: this.profilesFile,
      // Listening on the network would make the system's firewall ask whoever sits at this computer.
      VAULTCLIP_TEST_PHONE_HOST: '127.0.0.1',
      ...env
    };
    if (seed) seed(this.profile);
  }

  async start() {
    if (!this.profile) this.prepare();
    this.port = nextPort++;
    this.app = launchApp({ userData: this.profile.userData, cdpPort: this.port, mainPort: this.mainPort, env: this.env, offline: true });
    try {
      this.cdp = await Cdp.connectPage(this.port, isApp);
    } catch (err) {
      console.log(`Uygulama penceresi yok. exitCode=${this.app.proc.exitCode} günlük:\n${this.app.logs.join('') || '(boş)'}`);
      throw err;
    }
    this.errors = [];
    this.cdp.onEvent((method, e) => {
      if (method === 'Runtime.exceptionThrown') this.errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text);
      if (method === 'Runtime.consoleAPICalled' && e.type === 'error') this.errors.push(e.args.map((a) => a.value ?? a.description).join(' '));
    });
    await this.cdp.send('Runtime.enable');
    this.ui = new Ui(this.cdp);
    await this.ui.wait('.sidebar', 30000);
    return this;
  }

  /** Runs code in the main process, where a click on the window's own close button arrives. */
  async inMain(code) {
    const [target] = await (await fetch(`http://127.0.0.1:${this.mainPort}/json/list`)).json();
    const node = await Cdp.connectUrl(target.webSocketDebuggerUrl);
    try {
      return await node.evaluate(`((electron) => ${code})(process.mainModule.require('electron'))`);
    } finally {
      node.close();
    }
  }

  engineCalls() {
    return fs.existsSync(this.engineLog)
      ? fs.readFileSync(this.engineLog, 'utf-8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
      : [];
  }

  async stop() {
    this.cdp?.close();
    if (this.app) await stopApp(this.app.proc);
  }

  async end() {
    await this.stop();
    cleanupProfile(this.profile);
    assert.deepEqual(this.errors, [], 'pencere konsoluna hata düşmemeli');
  }
}

export function jobDone(ui, url, status = 'completed', timeoutMs = 30000) {
  return waitFor(async () => (await jobsOf(ui)).find((j) => j.url.includes(url) && j.status === status), { timeoutMs, intervalMs: 80, label: `${url} ${status}` });
}

/** An archive on disk from earlier use. `clips`: partial library items. */
export function seedLibrary(profile, clips) {
  const items = clips.map((clip, i) => {
    const format = clip.format ?? 'mp4';
    const file = path.join(profile.downloadRoot, `${clip.id ?? `clip-${i}`}.${format}`);
    if (!clip.missing && !clip.shared) fs.copyFileSync(path.join(FIXTURES, format === 'mp3' ? 'tone.mp3' : format === 'gif' ? 'tall.gif' : 'portrait-270x480.mp4'), file);
    const { missing: _missing, shared: _shared, daysAgo = i, ...rest } = clip;
    return {
      id: `clip-${i}`, videoKey: `test:${i}`, url: `https://x.com/hesap${i % 3}/status/77${String(i).padStart(6, '0')}`, platform: 'twitter',
      creatorHandle: `@hesap${i % 3}`, creatorName: `hesap${i % 3}`, title: `Video ${i}`, collection: 'Inbox', tags: [], format, filePath: file,
      fileName: path.basename(file), fileSize: 20000, duration: 3, thumbnailUrl: null, downloadedAt: new Date(Date.now() - daysAgo * DAY).toISOString(), source: 'app',
      ...rest
    };
  });
  fs.writeFileSync(path.join(profile.userData, 'library.json'), JSON.stringify(items));
}
