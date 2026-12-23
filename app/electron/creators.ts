import crypto from 'node:crypto';
import { classifyError } from '../shared/errors';
import { parseProfileInput, profileListUrls } from '../shared/profiles';
import type { AddCreatorResult, AppSettings, Creator, CreatorStatus, EnqueueRequest } from '../shared/types';
import type { ProfileListing, ProfileVideo } from './engine';
import type { StoredCreator } from './store';

// Followed creators (roadmap chunks 07 and 08): list a profile, queue the videos not seen before,
// remember what was seen. One creator is checked at a time; a check that the site refuses because of
// too many requests puts that platform on hold.

export const CHECK_LIMIT = 30;
const MAX_SEEN = 600;
export const COOLDOWN_MS = 2 * 60 * 60 * 1000;
export const TICK_MS = 5 * 60 * 1000;
/** A check that failed is not repeated on its own before this. */
export const RETRY_MS = 60 * 60 * 1000;
/** An account that is gone is still asked for now and then: it can come back, and the site can be wrong. */
export const GONE_RETRY_MS = 24 * 60 * 60 * 1000;
export const INTERVAL_CHOICES = [6, 12, 24] as const;
export const BACKFILL_CHOICES = [0, 10, 30] as const;

export interface CreatorStore {
  getSettings(): AppSettings;
  getCreators(): StoredCreator[];
  saveCreators(creators: StoredCreator[]): void;
}

export interface ProfileLister {
  listProfile(url: string, limit: number, settings: AppSettings): Promise<ProfileListing>;
}

type Enqueue = (req: EnqueueRequest) => unknown;

/** Same creator, same offset: checks spread out instead of all falling due in one tick (±20 %). */
export function jitter(id: string): number {
  const n = crypto.createHash('sha1').update(id).digest().readUInt16BE(0) / 0xffff;
  return 0.8 + n * 0.4;
}

/** The creators whose next check is due now, longest waiting first. */
export function computeDue(
  now: number,
  creators: readonly Creator[],
  intervalHours: number,
  cooldowns: ReadonlyMap<string, number>,
  lastTried: ReadonlyMap<string, number> = new Map()
): Creator[] {
  const interval = Math.max(1, intervalHours) * 60 * 60 * 1000;
  const last = (c: Creator) => (c.lastCheckedAt ? Date.parse(c.lastCheckedAt) || 0 : 0);
  return creators
    .filter((c) => {
      if (!c.enabled) return false;
      if ((cooldowns.get(c.platform) ?? 0) > now) return false;
      const gone = c.status === 'not_found';
      if (now - (lastTried.get(c.id) ?? 0) < (gone ? GONE_RETRY_MS : RETRY_MS)) return false;
      // Missed only because the network was gone: no need to wait for the next round.
      if (c.status === 'offline') return true;
      return now - last(c) >= (gone ? Math.max(interval, GONE_RETRY_MS) : interval) * jitter(c.id);
    })
    .sort((a, b) => last(a) - last(b));
}

/** More than a profile can pin to its top: that many known videos mean the listing overlaps the last one. */
const OVERLAP = 4;

/**
 * Videos of a listing posted since the last check. A listing is a window on the newest videos: when the
 * creator deletes one, an old video slides in at its end. What stands below the last known video is
 * therefore old, unless so much was posted that the window has moved past everything known.
 */
export function pickNew(videos: readonly ProfileVideo[], seen: ReadonlySet<string>): ProfileVideo[] {
  const known = videos.flatMap((v, i) => (seen.has(v.id) ? [i] : []));
  const end = videos.length >= CHECK_LIMIT && known.length >= OVERLAP ? known[known.length - 1] : videos.length;
  return videos.slice(0, end).filter((v) => !seen.has(v.id));
}

/** Newest of every tab first, so ten older videos are not ten Shorts and no video. */
function alternate(pages: readonly ProfileVideo[][]): ProfileVideo[] {
  const videos: ProfileVideo[] = [];
  for (let i = 0; pages.some((p) => i < p.length); i += 1) {
    for (const page of pages) if (page[i]) videos.push(page[i]);
  }
  return videos;
}

/** Messages that only a missing connection gives. A plain timeout can also be a long list or a slow site. */
const NO_NETWORK = /getaddrinfo|failed to resolve|could not resolve host|name resolution|name or service not known|network is unreachable|enotfound|errno 11001/i;
/** "Not found" this soon after adding means a mistyped name. */
const JUST_ADDED_MS = 10 * 60 * 1000;

function statusFor(err: unknown, justAdded: boolean): CreatorStatus {
  const raw = err instanceof Error ? err.message : String(err);
  const code = classifyError(raw);
  if (NO_NETWORK.test(raw)) return 'offline';
  if (code === 'login_required' || code === 'private') return 'needs_login';
  if (code === 'rate_limited' || code === 'blocked') return 'rate_limited';
  // "Unable to extract …" is what TikTok's missing accounts give, but also a dropped connection or a
  // changed page. Right after typing a name it means the name; later, only a clear answer means "gone".
  if (justAdded && code === 'not_found') return 'not_found';
  if (/http error 4(?:04|10)|does not exist|account (?:not found|has been terminated)/i.test(raw)) return 'not_found';
  return 'error';
}

export class CreatorService {
  private readonly checking = new Set<string>();
  private readonly cooldowns = new Map<string, number>();
  private readonly lastTried = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private readonly newListeners = new Set<(creator: Creator, count: number) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly store: CreatorStore,
    private readonly lister: ProfileLister,
    private readonly enqueue: Enqueue,
    /** False pauses the automatic checks (disk almost full). Checks the user starts still run. */
    private readonly canRun: () => boolean = () => true,
    private readonly limit: () => number = () => Infinity,
    /** What the system says about the network. False: nothing is asked, and a failure is not the account's fault. */
    private readonly online: () => boolean = () => true
  ) {}

  list(): Creator[] {
    return this.store.getCreators().map((c) => {
      const { seen: _seen, listed: _listed, ...creator } = c;
      return { ...creator, checking: this.checking.has(c.id) };
    });
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Called once per check that found something, never once per video. */
  onNewVideos(cb: (creator: Creator, count: number) => void): () => void {
    this.newListeners.add(cb);
    return () => this.newListeners.delete(cb);
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }

  private patch(id: string, patch: Partial<StoredCreator>): StoredCreator | null {
    const all = this.store.getCreators();
    const idx = all.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    all[idx] = { ...all[idx], ...patch };
    this.store.saveCreators(all);
    this.emit();
    return all[idx];
  }

  add(input: string, options: { collection?: string; backfill?: number } = {}): AddCreatorResult {
    const parsed = parseProfileInput(input);
    if (!parsed.ok) return parsed;
    const { platform, handle, profileUrl } = parsed.profile;
    const all = this.store.getCreators();
    if (all.some((c) => c.profileUrl.toLowerCase() === profileUrl.toLowerCase())) return { ok: false, problem: 'already_followed' };
    if (all.length >= this.limit()) return { ok: false, problem: 'limit_reached' };
    const settings = this.store.getSettings();
    const collection = options.collection && settings.collections.includes(options.collection) ? options.collection : settings.defaultCollection;
    const creator: StoredCreator = {
      id: crypto.randomUUID(),
      platform,
      handle,
      displayName: handle.replace(/^@/, ''),
      profileUrl,
      collection,
      enabled: true,
      status: 'new',
      lastCheckedAt: null,
      createdAt: new Date().toISOString(),
      backfill: (BACKFILL_CHOICES as readonly number[]).includes(options.backfill ?? 0) ? (options.backfill ?? 0) : 0,
      savedCount: 0,
      lastNewCount: 0,
      seen: []
    };
    this.store.saveCreators([creator, ...all]);
    this.emit();
    void this.check(creator.id);
    const { seen: _seen, ...visible } = creator;
    return { ok: true, creator: visible };
  }

  update(id: string, patch: { enabled?: unknown; collection?: unknown }): void {
    const clean: Partial<StoredCreator> = {};
    if (typeof patch.enabled === 'boolean') clean.enabled = patch.enabled;
    if (typeof patch.collection === 'string' && this.store.getSettings().collections.includes(patch.collection)) {
      clean.collection = patch.collection;
    }
    this.patch(id, clean);
  }

  /** Stops following. Saved videos stay in the archive. */
  remove(id: string): void {
    this.store.saveCreators(this.store.getCreators().filter((c) => c.id !== id));
    this.emit();
  }

  /** Checks one creator after any check already running. Resolves with the number of queued videos. */
  check(id: string): Promise<number> {
    if (this.checking.has(id)) return Promise.resolve(0);
    this.checking.add(id);
    this.emit();
    const run = this.chain.then(() => this.runCheck(id));
    this.chain = run.catch(() => {});
    return run;
  }

  async checkAll(): Promise<void> {
    await Promise.all(this.list().filter((c) => c.enabled).map((c) => this.check(c.id)));
  }

  private async runCheck(id: string): Promise<number> {
    try {
      const creator = this.store.getCreators().find((c) => c.id === id);
      if (!creator || this.stopped) return 0;
      this.lastTried.set(id, Date.now());
      const settings = this.store.getSettings();
      const firstCheck = creator.lastCheckedAt === null;
      const pages: { url: string; videos: ProfileVideo[] }[] = [];
      let displayName = '';
      let failure: unknown = null;
      for (const url of profileListUrls(creator)) {
        try {
          const listing = await this.lister.listProfile(url, CHECK_LIMIT, settings);
          pages.push({ url, videos: listing.videos });
          displayName ||= listing.displayName.replace(/ - (?:Shorts|Videos)$/, '');
        } catch (err) {
          // A channel without Shorts has no Shorts page; that is only a failure when nothing works.
          failure = err;
        }
      }
      const now = new Date().toISOString();
      const cut = !this.online();
      const status = cut ? 'offline' : statusFor(failure, firstCheck && Date.now() - Date.parse(creator.createdAt) < JUST_ADDED_MS);
      if (cut) this.lastTried.delete(id);
      if (failure && status === 'rate_limited') this.cooldowns.set(creator.platform, Date.now() + COOLDOWN_MS);
      if (pages.length === 0) {
        // A first check that failed stays "first", so the chosen older videos still come next time.
        this.patch(id, { status, lastNewCount: 0, ...(firstCheck || status === 'offline' ? {} : { lastCheckedAt: now }) });
        return 0;
      }
      // Unfollowed while the list was loading.
      const current = this.store.getCreators().find((c) => c.id === id);
      if (!current || this.stopped) return 0;
      // The first list of a tab only says what was there before; if that request failed or came back
      // empty, a later one does. Without this the whole back catalogue would arrive as "new".
      const listed = new Set(current.listed ?? []);
      const seen = new Set(current.seen);
      const fresh = firstCheck
        ? alternate(pages.map((p) => p.videos)).slice(0, Math.max(0, current.backfill))
        : alternate(pages.filter((p) => listed.has(p.url)).map((p) => pickNew(p.videos, seen)));
      for (const page of pages) if (page.videos.length > 0) listed.add(page.url);
      // Oldest first into the queue, so the archive ends up in the order they were posted.
      for (const video of [...fresh].reverse()) {
        this.enqueue({ url: video.url, collection: current.collection, format: 'mp4', source: 'follow' });
      }
      const updated = this.patch(id, {
        status: 'ok',
        displayName: displayName || current.displayName,
        lastCheckedAt: now,
        lastNewCount: fresh.length,
        savedCount: current.savedCount + fresh.length,
        listed: [...listed],
        seen: Array.from(new Set([...pages.flatMap((p) => p.videos.map((v) => v.id)), ...current.seen])).slice(0, MAX_SEEN)
      });
      if (updated && fresh.length > 0) for (const cb of this.newListeners) cb(updated, fresh.length);
      return fresh.length;
    } finally {
      this.checking.delete(id);
      this.emit();
    }
  }

  /** One scheduler step: checks the creator that has waited longest, if any is due. */
  async tick(now: number = Date.now()): Promise<void> {
    if (this.stopped || this.checking.size > 0) return;
    const settings = this.store.getSettings();
    if (!settings.syncEnabled || !this.canRun() || !this.online()) return;
    const [next] = computeDue(now, this.list(), settings.syncIntervalHours, this.cooldowns, this.lastTried);
    if (next) await this.check(next.id);
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick().catch(() => {}), TICK_MS);
    this.timer.unref?.();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
