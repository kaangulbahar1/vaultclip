// A believable archive for screenshots: scenes drawn by e2e/tools/demo-clips.cjs with made-up creators.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { strings } from '../../../site/src/strings.mjs';
import { appDir } from './harness.mjs';

// The same people, named for an English audience.
const EN_CREATORS = {
  '@colyuruyus': '@dunewalk', '@kahveci.mert': '@slowpour', '@duvarlar': '@plainwalls', '@zirvenotlari': '@ridgenotes', '@mavisu': '@bluewater', '@geceisi': '@nightshift',
  '@kiyida': '@byshore', '@plakodasi': '@recordroom', '@tarladan': '@fieldside', '@yavasseyler': '@slowthings', '@balkonda': '@onmybalcony', '@kuzeyde': '@farnorth', '@murekkep': '@inkandwater'
};

const CLIPS = [
  // scene, platform, creator, title (tr), title (en), collection, days ago, favourite
  ['dunes', 'tiktok', '@colyuruyus', 'Sabah altıda kumulların üstünde', 'Six in the morning on the dunes', 'Gezi', 1, true],
  ['coffee', 'instagram', '@kahveci.mert', 'Sütü tek seferde dök, bardağı çevir', 'Pour the milk once and turn the cup', 'Tarifler', 1, false],
  ['stairs', 'instagram', '@duvarlar', 'Öğle güneşi merdivende', 'Noon light on the stairs', 'Işık', 2, false],
  ['peaks', 'twitter', '@zirvenotlari', 'Dört günde Kaçkar geçişi', 'Crossing the Kaçkars in four days', 'Gezi', 3, false],
  ['pool', 'tiktok', '@mavisu', 'Havuz dibindeki ışığı böyle çektim', 'How I shot the light on a pool floor', 'Işık', 4, true],
  ['night', 'twitter', '@geceisi', 'Şehrin ışıkları on ikide', 'City lights at midnight', 'Işık', 6, false],
  ['sea', 'instagram', '@kiyida', 'Bugünün son dakikası', 'The last minute of today', 'Gezi', 8, true],
  ['disc', 'tiktok', '@plakodasi', 'Yan B, üçüncü parça', 'Side B, track three', 'Inbox', 9, false],
  ['field', 'instagram', '@tarladan', 'Gelincik zamanı', 'Poppy season', 'Gezi', 12, false],
  ['lamp', 'twitter', '@yavasseyler', 'On dakika hiçbir şey yapma', 'Do nothing for ten minutes', 'Inbox', 15, false],
  ['leaf', 'instagram', '@balkonda', 'Yaprağı ne zaman sulamalı', 'When to water the leaf', 'Bitkiler', 26, false],
  ['snow', 'tiktok', '@kuzeyde', 'İlk kar, telefonu cebine koy', 'First snow, put the phone away', 'Gezi', 30, true],
  ['aurora', 'twitter', '@kuzeyde', 'Bir saatlik gökyüzü', 'One hour of sky', 'Işık', 33, false],
  ['ink', 'instagram', '@murekkep', 'Suda iki renk', 'Two colours in water', 'Işık', 37, false]
];

export function ensureDemoClips(dir) {
  if (CLIPS.every(([scene]) => fs.existsSync(path.join(dir, `${scene}.mp4`)))) return dir;
  const electron = spawnSync(process.execPath, ['-e', 'process.stdout.write(require("electron"))'], { cwd: appDir, encoding: 'utf-8' }).stdout;
  const made = spawnSync(electron, [path.join(appDir, 'e2e', 'tools', 'demo-clips.cjs'), dir, '6'], { encoding: 'utf-8' });
  if (made.status !== 0) throw new Error(`Örnek klipler çizilemedi: ${made.stderr}`);
  return dir;
}

/** Fills a test profile. Call it before the app starts. Returns the library items. */
export function seedDemo(profile, clipsDir, { lang = 'tr', now = Date.now() } = {}) {
  const thumbs = path.join(profile.userData, 'thumbs');
  fs.mkdirSync(thumbs, { recursive: true });
  const names = { Gezi: 'Travel', Tarifler: 'Recipes', Işık: 'Light', Bitkiler: 'Plants' };
  const collection = (name) => (lang === 'en' ? (names[name] ?? name) : name);
  const person = (handle) => (lang === 'en' ? (EN_CREATORS[handle] ?? handle) : handle);
  const items = CLIPS.map(([scene, platform, handle, tr, en, where, days, favorite], i) => {
    const title = lang === 'en' ? en : tr;
    const creator = person(handle);
    const file = path.join(profile.downloadRoot, `${title}.mp4`);
    fs.copyFileSync(path.join(clipsDir, `${scene}.mp4`), file);
    const id = `demo-${scene}`;
    fs.copyFileSync(path.join(clipsDir, `${scene}.jpg`), path.join(thumbs, `${id}.jpg`));
    return {
      id,
      videoKey: `demo:${scene}`,
      url: `https://example.com/${creator.slice(1)}/${1000 + i}`,
      platform,
      creatorHandle: creator,
      creatorName: creator.slice(1),
      title,
      collection: collection(where),
      tags: [],
      transcript: strings[lang].clips[scene][2] || undefined,
      format: 'mp4',
      filePath: file,
      fileName: path.basename(file),
      fileSize: fs.statSync(file).size,
      duration: 6,
      thumbnailUrl: null,
      thumbnailPath: path.join(thumbs, `${id}.jpg`),
      favorite,
      downloadedAt: new Date(now - days * 86_400_000).toISOString(),
      source: 'app'
    };
  });
  fs.writeFileSync(path.join(profile.userData, 'library.json'), JSON.stringify(items));
  const settingsFile = path.join(profile.userData, 'settings.json');
  const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf-8'));
  Object.assign(settings, { language: lang, collections: ['Inbox', ...Object.keys(names).map(collection)] });
  fs.writeFileSync(settingsFile, JSON.stringify(settings));
  const creators = [
    ['@kuzeyde', 'tiktok', collection('Gezi'), 12],
    ['@zirvenotlari', 'tiktok', collection('Gezi'), 4],
    ['@mavisu', 'tiktok', collection('Işık'), 7]
  ].map(([name, platform, where, saved], i) => [person(name), platform, where, saved, i]).map(([handle, platform, where, saved, i]) => ({
    id: `creator-${i}`,
    platform,
    handle,
    displayName: handle,
    profileUrl: platform === 'tiktok' ? `https://www.tiktok.com/${handle}` : `https://www.youtube.com/${handle}`,
    collection: where,
    enabled: i !== 2,
    status: 'ok',
    lastCheckedAt: new Date(now - (i + 1) * 47 * 60_000).toISOString(),
    createdAt: new Date(now - 40 * 86_400_000).toISOString(),
    backfill: 0,
    savedCount: saved,
    lastNewCount: 0,
    seen: []
  }));
  fs.writeFileSync(path.join(profile.userData, 'creators.json'), JSON.stringify(creators));
  return items;
}
