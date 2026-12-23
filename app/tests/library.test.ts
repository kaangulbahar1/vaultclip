import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings, LibraryItem } from '../shared/types';
import { fold, matches, spokenMatch } from '../shared/search';
import { moveToCollection, removeItems, trimItem } from '../electron/library';
import { AppStore } from '../electron/store';
import { justify, ratioOf } from '../src/lib/justify';
import { ago, bytes, clock, monthKey, monthName, shortUrl } from '../src/lib/format';

const dirs = vi.hoisted(() => ({ userData: '', videos: '' }));
vi.mock('electron', () => ({
  app: { getPath: (name: string) => (name === 'userData' ? dirs.userData : dirs.videos), getLocale: () => 'tr', getPreferredSystemLanguages: () => ['tr-TR'] }
}));

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-lib-'));
  dirs.userData = path.join(root, 'data');
  dirs.videos = path.join(root, 'videos');
  fs.mkdirSync(dirs.userData);
  fs.mkdirSync(dirs.videos);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function item(id: string, extra: Partial<LibraryItem> = {}): LibraryItem {
  const filePath = path.join(dirs.videos, `${id}.mp4`);
  fs.writeFileSync(filePath, id);
  return {
    id, videoKey: id, url: `https://x.com/a/status/${id}`, platform: 'twitter', creatorHandle: '@kahveci', creatorName: 'Kahveci', title: `Başlık ${id}`, collection: 'Inbox', tags: [],
    format: 'mp4', filePath, fileName: `${id}.mp4`, fileSize: 1, duration: 10, thumbnailUrl: null, downloadedAt: '2026-12-01T10:00:00.000Z', source: 'app', ...extra
  };
}
function storeWith(items: LibraryItem[], settings: Partial<AppSettings> = {}): AppStore {
  fs.writeFileSync(path.join(dirs.userData, 'settings.json'), JSON.stringify({ downloadRoot: dirs.videos, collections: ['Inbox', 'Tarif'], ...settings }));
  fs.writeFileSync(path.join(dirs.userData, 'library.json'), JSON.stringify(items));
  return new AppStore();
}

describe('changes to the archive', () => {
  it('moves only the label, unless folders follow collections', () => {
    const store = storeWith([item('1'), item('2')], { organizationPreset: 'platform_creator' });
    moveToCollection(store, ['1'], 'Tarif');
    expect(store.getLibrary().map((i) => [i.id, i.collection, i.filePath])).toEqual([
      ['1', 'Tarif', path.join(dirs.videos, '1.mp4')],
      ['2', 'Inbox', path.join(dirs.videos, '2.mp4')]
    ]);
    store.updateSettings({ organizationPreset: 'collection_platform_creator' });
    moveToCollection(store, ['2'], 'Tarif');
    const moved = store.getLibrary().find((i) => i.id === '2')!;
    expect(moved.filePath).toContain(`${path.sep}Tarif${path.sep}`);
    expect(fs.readFileSync(moved.filePath, 'utf-8')).toBe('2');
    expect(fs.existsSync(path.join(dirs.videos, '2.mp4'))).toBe(false);
  });

  it('a file that cannot be moved stays put, and the others are still recorded', () => {
    const store = storeWith([item('1'), item('2'), item('3')], { organizationPreset: 'collection_platform_creator' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const rename = fs.renameSync;
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(from).endsWith('2.mp4')) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      rename(from, to);
    });
    expect(moveToCollection(store, ['1', '2', '3'], 'Tarif')).toEqual(['2']);
    vi.restoreAllMocks();
    expect(store.getLibrary().map((i) => [i.id, i.collection, fs.existsSync(i.filePath)])).toEqual([['1', 'Tarif', true], ['2', 'Inbox', true], ['3', 'Tarif', true]]);
  });

  it('keeps a clip whose file the trash refused', async () => {
    const store = storeWith([item('1'), item('2'), item('3')]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const trashed: string[] = [];
    const kept = await removeItems(store, ['1', '2', 'yok'], async (file) => {
      if (file.endsWith('2.mp4')) throw new Error('busy');
      trashed.push(path.basename(file));
      fs.rmSync(file);
    });
    expect([kept, trashed, store.getLibrary().map((i) => i.id)]).toEqual([['2'], ['1.mp4'], ['2', '3']]);
    await removeItems(store, ['3'], null);
    expect(fs.existsSync(path.join(dirs.videos, '3.mp4'))).toBe(true);
  });

  it('saves a trimmed piece next to the original, with its own thumbnail', async () => {
    const thumb = path.join(root, 't.jpg');
    fs.writeFileSync(thumb, 'jpg');
    const store = storeWith([item('1', { thumbnailPath: thumb, favorite: true })]);
    const trimmer = { trimMedia: async (_i: string, _s: number, _e: number, out: string) => fs.writeFileSync(out, 'kısa') };
    const made = await trimItem(store, trimmer, path.join(root), '1', 2.4, 7.4);
    expect(made).toMatchObject({ title: 'Başlık 1 (0:02–0:07)', duration: 5, favorite: false, source: 'trim', fileName: '1_trim_2-7.mp4' });
    expect(made.thumbnailPath).not.toBe(thumb);
    expect(store.getLibrary()).toHaveLength(2);
    for (const [s, e] of [[5, 5], [-1, 3], [NaN, 3], [6, 2]]) await expect(trimItem(store, trimmer, root, '1', s, e)).rejects.toThrow('range');
    await expect(trimItem(store, trimmer, root, 'yok', 0, 1)).rejects.toThrow('not found');
  });

  it('renames and removes a collection everywhere it is used', () => {
    const store = storeWith([item('1', { collection: 'Tarif' })], { defaultCollection: 'Tarif', rules: [{ id: 'r', match: '@a', collection: 'Tarif' }] });
    store.replaceCollection('Tarif', 'Yemek');
    expect(store.getSettings()).toMatchObject({ collections: ['Inbox', 'Yemek'], defaultCollection: 'Yemek', rules: [{ collection: 'Yemek' }] });
    store.replaceCollection('Yemek', null);
    expect(store.getSettings()).toMatchObject({ collections: ['Inbox'], defaultCollection: 'Inbox', rules: [] });
    expect(new AppStore().getLibrary()[0].collection).toBe('Inbox');
  });

  it('opens data written by 1.x and repairs an incomplete creator list', () => {
    const old = item('1') as unknown as Record<string, unknown>;
    fs.writeFileSync(path.join(dirs.userData, 'creators.json'), JSON.stringify([{ id: 'c', platform: 'tiktok', handle: '@a', profileUrl: 'https://www.tiktok.com/@a' }]));
    const store = storeWith([old as unknown as LibraryItem], { cookiesBrowser: 'chrome', bridgePort: 47821 });
    expect(store.getLibrary()).toHaveLength(1);
    expect(store.getSettings()).toMatchObject({ cookiesBrowser: 'chrome', theme: 'system', syncEnabled: true });
    expect(store.getCreators()[0].seen).toEqual([]);
  });

  it('remembers waiting links until they are done', () => {
    const store = storeWith([]);
    store.writeQueue([{ url: 'https://x.com/a/status/1' }]);
    expect(new AppStore().readQueue()).toEqual([{ url: 'https://x.com/a/status/1' }]);
    store.writeQueue([]);
    expect(fs.existsSync(path.join(dirs.userData, 'queue.json'))).toBe(false);
  });
});

describe('search', () => {
  it('treats İ, I, ı and i, and accented letters, as one', () => {
    expect(fold('IŞIK İstanbul Çiçeği CAFÉ')).toBe('isik istanbul cicegi cafe');
    const clip = item('1', { title: 'Şehrin IŞIKLARI', tags: ['gece'], transcript: 'Önce suyu kaynat', platform: 'youtube' });
    for (const yes of ['ışık', 'isik', 'SEHRIN', 'gece şehrin', 'kaynat onc', '@KAHVECİ', 'youtube', '  ']) expect(matches(clip, yes), yes).toBe(true);
    for (const no of ['ışıkk', 'gece deniz']) expect(matches(clip, no), no).toBe(false);
  });
});

describe('why a clip was found', () => {
  const said = 'Önce suyu ILIK tut. Sonra çayı ekle, üç dakika bekle ve bardağı kendine doğru eğ, köpüğü en son koy ki dağılmasın.';
  const clip = () => item('a', { title: 'Çay', transcript: said });

  it('shows the sentence with the words as they were said', () => {
    const [before, hit, after] = spokenMatch(clip(), 'ılık')!;
    expect(hit).toBe('ILIK');
    expect(before).toBe('Önce suyu ');
    expect(after.startsWith(' tut. Sonra')).toBe(true);
    expect(spokenMatch(clip(), 'CAYI')![1]).toBe('çayı');
  });

  it('cuts long text at whole words and marks the cut', () => {
    const [before, hit, after] = spokenMatch(clip(), 'bardagi')!;
    expect([before, hit]).toEqual(['…dakika bekle ve ', 'bardağı']);
    expect(after.endsWith('…') || said.endsWith(after)).toBe(true);
    expect(said).toContain(after.replace('…', ''));
  });

  it('counts combined letters and emoji correctly', () => {
    const odd = item('b', { transcript: 'I\u0307stanbul 👩‍🍳 cafe\u0301 I\u0307zmir' });
    expect(spokenMatch(odd, 'izmir')![1]).toBe('I\u0307zmir');
    expect(spokenMatch(odd, 'cafe')![1].normalize('NFC').slice(0, 3)).toBe('caf');
  });

  it('is silent when the title answered or there is no spoken text', () => {
    expect(spokenMatch(clip(), 'zürafa')).toBeNull();
    expect(spokenMatch(item('c', { title: 'Ilık' }), 'ilik')).toBeNull();
    expect(spokenMatch(clip(), '   ')).toBeNull();
  });
});

describe('archive wall', () => {
  const shapes = [9 / 16, 1, 16 / 9, 9 / 16, 9 / 16, 4 / 5, 9 / 16, 16 / 9, 1, 9 / 16, 9 / 16, 9 / 16, 1].map((r) => ({ width: r * 1000, height: 1000 }));
  it('ends every full row flush, near the wanted height, in order', () => {
    for (const width of [560, 640, 980, 1400, 2200]) {
      const rows = justify(shapes, (s) => s, width, 250, 10);
      expect(rows.flatMap((r) => r.cells.map((c) => c.item))).toEqual(shapes);
      for (const row of rows.slice(0, -1)) {
        const total = row.cells.reduce((sum, c) => sum + c.width, 0) + 10 * (row.cells.length - 1);
        expect(total).toBeCloseTo(width, 3);
        expect(row.height).toBeGreaterThan(120);
        expect(row.height).toBeLessThan(350);
      }
      expect(rows.at(-1)!.height).toBeLessThanOrEqual(250);
    }
  });
  it('survives no width and odd shapes', () => {
    expect(justify(shapes, (s) => s, 0, 250, 10)).toEqual([]);
    expect(ratioOf({})).toBeCloseTo(9 / 16);
    expect(ratioOf({ width: 5000, height: 10 })).toBe(2.2);
    expect(ratioOf({ width: 1, height: 1000 })).toBe(0.5);
  });
});

describe('wording of numbers and dates', () => {
  it('writes them in the chosen language', () => {
    expect([clock(0), clock(65), clock(3725), clock(null)]).toEqual(['0:00', '1:05', '1:02:05', '0:00']);
    expect([bytes(12_345_678, 'tr'), bytes(2_345_678_901, 'tr'), bytes(2_345_678_901, 'en'), bytes(900, 'en')]).toEqual(['12 MB', '2,3 GB', '2.3 GB', '1 KB']);
    expect([monthName(monthKey('2026-12-05T10:00:00'), 'tr'), monthName('2026-12', 'en'), monthName('', 'tr')]).toEqual(['Aralık 2026', 'December 2026', '']);
    const now = Date.parse('2026-12-23T12:00:00Z');
    expect([ago('2026-12-23T11:59:50Z', 'tr', now), ago('2026-12-23T11:55:00Z', 'tr', now), ago('2026-12-22T12:00:00Z', 'en', now), ago('bozuk', 'tr', now)]).toEqual(['az önce', '5 dakika önce', 'yesterday', '']);
    expect(shortUrl('https://www.tiktok.com/@a/video/1/?lang=tr#x')).toBe('tiktok.com/@a/video/1');
  });
});
