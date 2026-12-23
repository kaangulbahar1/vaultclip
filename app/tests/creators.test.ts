import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings, EnqueueRequest } from '../shared/types';
import { parseProfileInput, profileListUrls } from '../shared/profiles';
import { computeDue, COOLDOWN_MS, CreatorService, jitter, pickNew, RETRY_MS } from '../electron/creators';
import { parseProfileListing, type ProfileListing, type ProfileVideo } from '../electron/engine';
import { isNewer } from '../electron/updates';
import type { StoredCreator } from '../electron/store';

vi.mock('electron', () => ({ app: { getPath: () => '' } }));

const HOUR = 3_600_000;
const video = (n: number, kind = 'v'): ProfileVideo => ({ id: `${kind}${n}`, url: `https://www.tiktok.com/@a/video/${n}`, title: '' });

describe('profile links', () => {
  it('reads the accounts that can be followed', () => {
    for (const [input, url] of [
      ['tiktok.com/@kahve.ci', 'https://www.tiktok.com/@kahve.ci'],
      ['https://www.tiktok.com/@kahve.ci/video/123?lang=tr', 'https://www.tiktok.com/@kahve.ci'],
      ['https://m.youtube.com/@Gezgin/shorts', 'https://www.youtube.com/@Gezgin'],
      ['https://www.youtube.com/@%C3%A7izer', 'https://www.youtube.com/@%C3%A7izer'],
      ['youtube.com/channel/UCabcdefghijklmnopqrstuv', 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv']
    ]) {
      const parsed = parseProfileInput(input);
      expect(parsed.ok && parsed.profile.profileUrl, input).toBe(url);
    }
  });

  it('says why the others cannot', () => {
    for (const [input, problem] of [
      ['https://x.com/naval', 'unsupported_x'],
      ['instagram.com/nasa', 'unsupported_instagram'],
      ['https://vimeo.com/user1', 'unsupported_site'],
      ['merhaba', 'not_a_profile'],
      ['https://www.tiktok.com/foryou', 'not_a_profile'],
      ['https://www.youtube.com/watch?v=abc', 'not_a_profile'],
      ['tiktok.com/@a b', 'not_a_profile'],
      ['', 'not_a_profile']
    ]) {
      expect(parseProfileInput(input), input).toEqual({ ok: false, problem });
    }
  });

  it('reads both tabs of a channel', () => {
    expect(profileListUrls({ platform: 'youtube', profileUrl: 'https://www.youtube.com/@a' })).toEqual(['https://www.youtube.com/@a/shorts', 'https://www.youtube.com/@a/videos']);
  });
});

describe('what the engine lists', () => {
  it('flattens tabs, skips repeats and entries without a link', () => {
    const e = (id: string) => ({ id, url: `https://www.youtube.com/watch?v=${id}`, title: id });
    expect(
      parseProfileListing({ channel: ' Kanal ', entries: [{ entries: [e('a'), e('b')] }, e('a'), null, { id: 'c' }, { id: 'd', url: 'd', webpage_url: 'https://www.youtube.com/watch?v=d' }] })
    ).toEqual({ displayName: 'Kanal', videos: [{ ...e('a') }, { ...e('b') }, { id: 'd', url: 'https://www.youtube.com/watch?v=d', title: '' }] });
    expect(parseProfileListing({})).toEqual({ displayName: '', videos: [] });
  });
});

describe('new version notice', () => {
  it('speaks up only for a higher release number', () => {
    expect([isNewer('v2.0.1', '2.0.0'), isNewer('v2.1.0', '2.0.9'), isNewer('10.0.0', '9.9.9')]).toEqual([true, true, true]);
    expect([isNewer('v2.0.0', '2.0.0'), isNewer('v1.9.9', '2.0.0'), isNewer('v3.0.0-beta', '2.0.0'), isNewer('latest', '2.0.0')]).toEqual([false, false, false, false]);
  });
});

describe('when to check', () => {
  const at = Date.parse('2026-12-23T12:00:00Z');
  const creator = (id: string, hoursAgo: number | null, extra: Partial<StoredCreator> = {}): StoredCreator => ({
    id, platform: 'tiktok', handle: `@${id}`, displayName: id, profileUrl: `https://www.tiktok.com/@${id}`, collection: 'Inbox', enabled: true, status: 'ok',
    lastCheckedAt: hoursAgo === null ? null : new Date(at - hoursAgo * HOUR).toISOString(), createdAt: '', backfill: 0, savedCount: 0, lastNewCount: 0, seen: [], ...extra
  });

  it('spreads checks out by up to a fifth, always the same for one creator', () => {
    for (const id of ['a', 'b', 'c', 'd']) {
      expect(jitter(id)).toBe(jitter(id));
      expect(jitter(id)).toBeGreaterThanOrEqual(0.8);
      expect(jitter(id)).toBeLessThanOrEqual(1.2);
    }
  });

  it('picks the longest waiting first and leaves out paused, missing, cooling and just tried ones', () => {
    const all = [
      creator('fresh', 1),
      creator('old', 40),
      creator('older', 60),
      creator('paused', 60, { enabled: false }),
      creator('gone', 60, { status: 'not_found' }),
      creator('tried', 60),
      creator('yt', 60, { platform: 'youtube' })
    ];
    const due = computeDue(at, all, 12, new Map([['youtube', at + COOLDOWN_MS]]), new Map([['tried', at - RETRY_MS / 2]]));
    expect(due.map((c) => c.id)).toEqual(['older', 'old']);
  });

  it('takes the newest few on the first check and only unseen ones later', () => {
    const list = [5, 4, 3, 2, 1].map((n) => video(n));
    expect(pickNew(list, new Set(), true, 0)).toEqual([]);
    expect(pickNew(list, new Set(), true, 2).map((v) => v.id)).toEqual(['v5', 'v4']);
    expect(pickNew(list, new Set(['v3', 'v2', 'v1']), false, 0).map((v) => v.id)).toEqual(['v5', 'v4']);
  });
});

describe('CreatorService', () => {
  let stored: StoredCreator[];
  let queued: EnqueueRequest[];
  let listings: Map<string, ProfileListing | Error>;
  let service: CreatorService;
  let limit: number;
  let canRun: boolean;
  const settings = { collections: ['Inbox', 'Tarif'], defaultCollection: 'Inbox', syncEnabled: true, syncIntervalHours: 12 } as unknown as AppSettings;
  const asked: string[] = [];
  const list = (videos: ProfileVideo[], displayName = 'Kahveci') => ({ videos, displayName });

  beforeEach(() => {
    stored = [];
    queued = [];
    asked.length = 0;
    listings = new Map();
    limit = 10;
    canRun = true;
    service = new CreatorService(
      { getSettings: () => settings, getCreators: () => structuredClone(stored), saveCreators: (c) => { stored = structuredClone(c); } },
      {
        listProfile: async (url) => {
          asked.push(url);
          const found = listings.get(url);
          if (!found) throw new Error('HTTP Error 404: Not Found');
          if (found instanceof Error) throw found;
          return found;
        }
      },
      (req) => queued.push(req),
      () => canRun,
      () => limit
    );
  });
  afterEach(() => {
    service.stop();
    vi.useRealTimers();
  });
  const settled = () => vi.waitFor(() => expect(service.list().some((c) => c.checking)).toBe(false));

  it('brings the chosen number of older videos, oldest first, then only new ones', async () => {
    const url = 'https://www.tiktok.com/@a.b';
    listings.set(url, list(Array.from({ length: 15 }, (_, i) => video(15 - i))));
    const news: number[] = [];
    service.onNewVideos((_c, count) => news.push(count));
    const added = service.add('tiktok.com/@a.b', { collection: 'Tarif', backfill: 10 });
    expect(added.ok).toBe(true);
    await settled();
    expect(queued.map((q) => q.url.split('/').pop())).toEqual(['6', '7', '8', '9', '10', '11', '12', '13', '14', '15']);
    expect(queued.every((q) => q.collection === 'Tarif' && q.source === 'follow')).toBe(true);
    queued.length = 0;
    listings.set(url, list([17, 16, 15, 14].map((n) => video(n))));
    expect(await service.check(stored[0].id)).toBe(2);
    expect(queued.map((q) => q.url.split('/').pop())).toEqual(['16', '17']);
    expect(await service.check(stored[0].id)).toBe(0);
    expect(service.list()[0]).toMatchObject({ savedCount: 12, displayName: 'Kahveci', status: 'ok' });
    expect(service.list()[0]).not.toHaveProperty('seen');
    expect(news).toEqual([10, 2]);
  });

  it('mixes both tabs of a channel and lives with a missing one', async () => {
    listings.set('https://www.youtube.com/@kanal/shorts', list([video(3, 's'), video(2, 's'), video(1, 's')]));
    listings.set('https://www.youtube.com/@kanal/videos', list(Array.from({ length: 12 }, (_, i) => video(12 - i))));
    service.add('youtube.com/@kanal', { backfill: 10 });
    await settled();
    expect(queued).toHaveLength(10);
    listings.delete('https://www.youtube.com/@kanal/shorts');
    listings.set('https://www.youtube.com/@kanal/videos', list([video(13)]));
    expect(await service.check(stored[0].id)).toBe(1);
    expect(stored[0].status).toBe('ok');
  });

  it('refuses a second time, over the limit, and other sites', async () => {
    service.add('tiktok.com/@ab');
    expect(service.add('https://www.tiktok.com/@AB')).toEqual({ ok: false, problem: 'already_followed' });
    limit = 1;
    expect(service.add('tiktok.com/@cd')).toEqual({ ok: false, problem: 'limit_reached' });
    expect(service.add('x.com/a')).toEqual({ ok: false, problem: 'unsupported_x' });
    await settled();
    expect(stored).toHaveLength(1);
  });

  it('keeps a failed first check as the first one, and rests a site that refuses', async () => {
    listings.set('https://www.tiktok.com/@ab', new Error('HTTP Error 429: Too Many Requests'));
    service.add('tiktok.com/@ab', { backfill: 10 });
    await settled();
    expect(stored[0]).toMatchObject({ status: 'rate_limited', lastCheckedAt: null });
    asked.length = 0;
    await service.tick(Date.now() + RETRY_MS + 1);
    expect(asked).toEqual([]);
    listings.set('https://www.tiktok.com/@ab', list([video(2), video(1)]));
    await service.tick(Date.now() + COOLDOWN_MS + 1);
    expect(queued).toHaveLength(2);
  });

  it('checks nothing on its own while the disk is full or following is off', async () => {
    listings.set('https://www.tiktok.com/@ab', list([video(1)]));
    service.add('tiktok.com/@ab');
    await settled();
    asked.length = 0;
    const later = Date.now() + 48 * HOUR;
    canRun = false;
    await service.tick(later);
    canRun = true;
    service.update(stored[0].id, { enabled: false });
    await service.tick(later);
    expect(asked).toEqual([]);
    service.update(stored[0].id, { enabled: true, collection: 'Yok böyle' });
    await service.tick(later);
    expect(asked).toHaveLength(1);
    expect(stored[0].collection).toBe('Inbox');
  });

  it('queues nothing for someone unfollowed while the list was loading', async () => {
    let finish!: (l: ProfileListing) => void;
    const slow = new CreatorService(
      { getSettings: () => settings, getCreators: () => structuredClone(stored), saveCreators: (c) => { stored = structuredClone(c); } },
      { listProfile: () => new Promise((resolve) => (finish = resolve)) },
      (req) => queued.push(req)
    );
    slow.add('tiktok.com/@ab', { backfill: 10 });
    await vi.waitFor(() => expect(finish).toBeDefined());
    slow.remove(stored[0].id);
    finish(list([video(1)]));
    await vi.waitFor(() => expect(slow.list()).toEqual([]));
    await new Promise((r) => setTimeout(r, 10));
    expect(queued).toEqual([]);
  });
});
