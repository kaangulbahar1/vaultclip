import { app, BrowserWindow, ipcMain, session, shell, WebContentsView, type IpcMainInvokeEvent, type Session } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { BrowseSite, BrowseState, DownloadJob, Platform } from '../shared/types';
import { linkProblem, normalizeLinkToken } from '../shared/links';
import { BROWSE_SITES, browserUserAgent, isSignedIn, platformSite, SITE_HOME, siteOf, staysInside, toCookieFile } from './browseRules';
import { findExistingDownload, type DownloadManager } from './downloader';
import { isSafeExternalUrl, RateLimiter } from './guards';
import { detectPlatform, extractVideoKey } from './organizer';
import type { AppStore } from './store';

// The in-app browser ("Gez"): X, Instagram and TikTok in a view of the app window, with the same save
// buttons the extension draws. The pages run in their own session, sandboxed, with no access to the
// app: the only thing their preload can do is ask the main process to save, check or follow a link.

const PARTITION = 'persist:browse';
const COOKIE_FILE = /^session-cookies-[0-9a-f-]{36}\.txt$/;

export class BrowseManager {
  private view: WebContentsView | null = null;
  private window: BrowserWindow | null = null;
  private visible = false;
  private bounds = { x: 0, y: 0, width: 0, height: 0 };
  private signedIn: BrowseSite[] = [];
  private error: string | null = null;
  private site: BrowseSite | null = null;
  private readonly lastUrl = new Map<BrowseSite, string>();
  /** Asked for but not shown yet: until then the old page is still there and must not count. */
  private pending: string | null = null;
  private readonly css: string;
  private readonly saves = new RateLimiter(30, 60_000);

  constructor(
    private readonly store: AppStore,
    private readonly downloader: DownloadManager,
    private readonly cookieDir: string,
    private readonly onState: (state: BrowseState) => void,
    private readonly openArchiveItem: (itemId: string) => void
  ) {
    this.css = fs.readFileSync(path.join(__dirname, 'browse-content.css'), 'utf-8');
    this.removeLeftoverCookieFiles();
    this.registerPageHandlers();
    const ses = this.session();
    ses.setUserAgent(browserUserAgent(ses.getUserAgent()));
    // Pages may go full screen; camera, microphone, location, notifications and the rest are refused.
    ses.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'fullscreen'));
    ses.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen');
    ses.on('will-download', (event) => event.preventDefault());
    ses.cookies.on('changed', () => this.refreshSignedInSoon());
    void this.refreshSignedIn();
  }

  private session(): Session {
    return session.fromPartition(PARTITION);
  }

  state(): BrowseState {
    const wc = this.view?.webContents;
    return {
      site: this.site,
      url: wc?.getURL() ?? '',
      title: wc?.getTitle() ?? '',
      loading: wc?.isLoading() ?? false,
      canGoBack: wc?.navigationHistory.canGoBack() ?? false,
      canGoForward: wc?.navigationHistory.canGoForward() ?? false,
      signedIn: [...this.signedIn],
      error: this.error
    };
  }

  private emit(): void {
    this.onState(this.state());
  }

  private signedInTimer: NodeJS.Timeout | null = null;
  private refreshSignedInSoon(): void {
    if (this.signedInTimer) return;
    this.signedInTimer = setTimeout(() => {
      this.signedInTimer = null;
      void this.refreshSignedIn();
    }, 500);
  }

  private async refreshSignedIn(): Promise<void> {
    try {
      const cookies = await this.session().cookies.get({});
      const next = BROWSE_SITES.filter((site) => isSignedIn(cookies, site));
      if (next.join() === this.signedIn.join()) return;
      this.signedIn = next;
      this.emit();
    } catch {
      // the next cookie change asks again
    }
  }

  private ensureView(): WebContentsView {
    if (this.view && !this.view.webContents.isDestroyed()) return this.view;
    const view = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        preload: path.join(__dirname, 'browse-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false
      }
    });
    const wc = view.webContents;
    wc.setWindowOpenHandler(({ url }) => {
      if (staysInside(url)) void wc.loadURL(url);
      else if (isSafeExternalUrl(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    const guard = (event: Electron.Event, url: string) => {
      if (staysInside(url)) return;
      event.preventDefault();
      if (isSafeExternalUrl(url)) void shell.openExternal(url);
    };
    wc.on('will-navigate', guard);
    // A redirect the user did not choose is only refused, never handed to another program.
    wc.on('will-redirect', (event, url, _inPlace, isMainFrame) => {
      if (isMainFrame && !staysInside(url)) event.preventDefault();
    });
    wc.on('dom-ready', () => void wc.insertCSS(this.css).catch(() => {}));
    const changed = () => {
      const url = wc.getURL();
      const site = siteOf(url);
      if (site && !this.pending) {
        this.site = site;
        this.lastUrl.set(site, url);
      }
      this.emit();
    };
    wc.on('did-start-loading', () => {
      this.error = null;
      this.emit();
    });
    wc.on('did-stop-loading', changed);
    wc.on('did-navigate', () => {
      this.pending = null;
      changed();
    });
    wc.on('did-navigate-in-page', changed);
    wc.on('page-title-updated', changed);
    wc.on('did-fail-load', (_e, code, description, _url, isMainFrame) => {
      // -3 = aborted: the page moved on by itself, or the guard above refused it.
      if (!isMainFrame || code === -3) return;
      this.error = description || String(code);
      this.emit();
    });
    wc.on('render-process-gone', () => {
      this.error = 'crashed';
      this.emit();
    });
    this.view = view;
    return view;
  }

  /** Shows a site: where it was left, or its home page. */
  open(site: BrowseSite, url?: string): void {
    const view = this.ensureView();
    this.site = site;
    this.error = null;
    const target = url && siteOf(url) === site ? url : (this.lastUrl.get(site) ?? SITE_HOME[site]);
    if (view.webContents.getURL() === target) this.pending = null;
    else {
      this.pending = target;
      void view.webContents.loadURL(target).catch(() => {});
    }
    this.apply();
    this.emit();
  }

  /** The window reports where the page belongs, and hides it whenever a menu or dialog must be on top. */
  place(window: BrowserWindow | null, visible: boolean, bounds?: { x: number; y: number; width: number; height: number }): void {
    this.window = window;
    this.visible = visible;
    if (bounds) this.bounds = bounds;
    this.apply();
  }

  private apply(): void {
    if (!this.view || !this.window || this.window.isDestroyed()) return;
    const attached = this.window.contentView.children.includes(this.view);
    if (!this.visible) {
      if (attached) this.window.contentView.removeChildView(this.view);
      return;
    }
    if (!attached) this.window.contentView.addChildView(this.view);
    this.view.setBounds(this.bounds);
    this.view.setBorderRadius(10);
  }

  back(): void {
    this.view?.webContents.navigationHistory.goBack();
  }

  forward(): void {
    this.view?.webContents.navigationHistory.goForward();
  }

  reload(): void {
    if (this.pending) void this.view?.webContents.loadURL(this.pending).catch(() => {});
    else this.view?.webContents.reload();
  }

  /** Deletes one site's cookies and stored data, or everything. */
  async signOut(site: BrowseSite): Promise<void> {
    const ses = this.session();
    const cookies = await ses.cookies.get({});
    for (const c of cookies) {
      const host = (c.domain || '').replace(/^\./, '');
      if (siteOf(`https://${host}/`) !== site) continue;
      await ses.cookies.remove(`https://${host}${c.path || '/'}`, c.name).catch(() => {});
    }
    for (const origin of [new URL(SITE_HOME[site]).origin]) {
      await ses.clearStorageData({ origin, storages: ['localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] }).catch(() => {});
    }
    this.lastUrl.delete(site);
    if (this.site === site) this.view?.webContents.reload();
    await this.refreshSignedIn();
  }

  /**
   * The signed-in session of one site as a cookie file for a single yt-dlp run (D-049). Only used
   * after the post was refused without it. The file is readable by this user only and deleted after.
   */
  async lendCookies(platform: Platform): Promise<{ file: string; release: () => void } | null> {
    const site = platformSite(platform);
    if (!site) return null;
    const cookies = await this.session().cookies.get({});
    if (!isSignedIn(cookies, site)) return null;
    fs.mkdirSync(this.cookieDir, { recursive: true });
    const file = path.join(this.cookieDir, `session-cookies-${crypto.randomUUID()}.txt`);
    fs.writeFileSync(file, toCookieFile(cookies, site), { encoding: 'utf-8', mode: 0o600 });
    return { file, release: () => fs.rmSync(file, { force: true }) };
  }

  /** At the start, because a crash can leave one behind, and at quit, when a run may not get to its end. */
  removeLeftoverCookieFiles(): void {
    try {
      for (const name of fs.readdirSync(this.cookieDir)) {
        if (COOKIE_FILE.test(name)) fs.rmSync(path.join(this.cookieDir, name), { force: true });
      }
    } catch {
      // no folder yet
    }
  }

  /** Called by the page's save button (browse-preload.js). Only this view's own top frame is answered. */
  private registerPageHandlers(): void {
    const fromPage = (event: IpcMainInvokeEvent): boolean =>
      Boolean(this.view) &&
      event.sender === this.view?.webContents &&
      event.senderFrame === event.sender.mainFrame &&
      siteOf(event.senderFrame?.url ?? '') !== null;
    const language = () => this.store.getSettings().language;

    ipcMain.handle('page:save', (event, rawUrl: unknown) => {
      if (!fromPage(event) || typeof rawUrl !== 'string' || !this.saves.allow('page')) return { ok: false };
      const problem = linkProblem(rawUrl, language());
      if (problem) return { ok: false, rejected: true, error: problem };
      const settings = this.store.getSettings();
      const job = this.downloader.enqueue({
        url: normalizeLinkToken(rawUrl) ?? rawUrl,
        collection: settings.defaultCollection,
        format: settings.defaultFormat,
        source: 'browse'
      });
      if (job.status === 'failed') return { ok: false, rejected: true, error: job.error };
      return { ok: true, data: { ok: true, job: publicJob(job) } };
    });
    ipcMain.handle('page:status', (event) => {
      if (!fromPage(event)) return { ok: false };
      // Only the jobs these pages started: a site has no business knowing the rest of the queue.
      const jobs = this.downloader.getJobs().filter((j) => j.source === 'browse');
      return { ok: true, data: { ok: true, jobs: jobs.slice(0, 20).map(publicJob) } };
    });
    ipcMain.handle('page:check', (event, rawUrl: unknown) => {
      if (!fromPage(event) || typeof rawUrl !== 'string') return { ok: false };
      const platform = detectPlatform(rawUrl);
      const existing = findExistingDownload(this.store, extractVideoKey(rawUrl, platform), this.store.getSettings().defaultFormat);
      return { ok: true, data: { ok: true, exists: Boolean(existing), itemId: existing?.id ?? null } };
    });
    ipcMain.handle('page:open', (event, itemId: unknown) => {
      const known = fromPage(event) && this.store.getLibrary().some((x) => x.id === itemId);
      if (known) this.openArchiveItem(itemId as string);
      return { ok: known };
    });
    ipcMain.on('page:language', (event) => {
      event.returnValue = language();
    });
  }
}

function publicJob(job: DownloadJob): Pick<DownloadJob, 'id' | 'status' | 'progress' | 'error' | 'itemId'> {
  return { id: job.id, status: job.status, progress: job.progress, error: job.error, itemId: job.itemId };
}

export function browseCookieDir(): string {
  return path.join(app.getPath('userData'), 'tmp');
}
