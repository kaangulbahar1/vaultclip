// VC-002: the extension's texts come from _locales (tr, en). CI cannot run the Edge e2e, so this checks
// statically that both locales have the same keys and placeholders, every key the code uses exists,
// and no hard-coded English UI text is left in the scripts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const extDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'extension');
const read = (rel) => fs.readFileSync(path.join(extDir, rel), 'utf-8');
const locales = Object.fromEntries(['en', 'tr'].map((l) => [l, JSON.parse(read(`_locales/${l}/messages.json`))]));
const sources = ['manifest.json', 'popup.html', 'popup.js', 'content.js', 'background.js'].map((f) => [f, read(f)]);

function usedKeys() {
  const keys = new Set();
  const patterns = [
    /__MSG_(\w+)__/g,
    /data-i18n="(\w+)"/g,
    /(?:msg|getMessage)\('(\w+)'/g,
    /setLink\([^,]+,\s*'\w+',\s*'(\w+)'/g,
    /end\('\w+',\s*'(\w+)'/g,
    /\?\s*'(\w+)'\s*:\s*'openApp'/g,
    /set(?:Pill|TabButton)\('[\w-]+',\s*'(\w+)'/g,
    /:\s*'(job\w+)'/g
  ];
  for (const [, src] of sources) {
    for (const re of patterns) for (const m of src.matchAll(re)) keys.add(m[1]);
  }
  return keys;
}

test('manifest is localized with English as the fallback', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.default_locale, 'en');
  assert.equal(manifest.name, '__MSG_extName__');
  assert.ok(locales.en.extName.message.startsWith('VaultClip'));
  assert.ok(locales.tr.extName.message.startsWith('VaultClip'));
});

test('tr and en have the same keys and placeholders, no empty or untranslated text', () => {
  assert.deepEqual(Object.keys(locales.tr).sort(), Object.keys(locales.en).sort());
  for (const key of Object.keys(locales.en)) {
    const en = locales.en[key];
    const tr = locales.tr[key];
    assert.ok(en.message.trim() && tr.message.trim(), `${key} boş`);
    // Same placeholder names and the same $1/$2 mapping, and both texts use every placeholder.
    assert.deepEqual(tr.placeholders || {}, en.placeholders || {}, `${key} placeholder`);
    for (const name of Object.keys(en.placeholders || {})) {
      for (const [lang, m] of [['en', en], ['tr', tr]]) {
        assert.ok(m.message.toUpperCase().includes(`$${name.toUpperCase()}$`), `${key}: ${lang} metninde $${name}$ yok`);
      }
    }
  }
  const same = Object.keys(locales.en).filter((k) => locales.en[k].message === locales.tr[k].message);
  assert.deepEqual(same, [], 'çevrilmemiş anahtarlar');
});

test('every message key the extension uses exists, and every shipped key is used', () => {
  const keys = usedKeys();
  assert.ok(keys.size >= 20, `beklenenden az anahtar bulundu: ${keys.size}`);
  const missing = [...keys].filter((k) => !(k in locales.en));
  assert.deepEqual(missing, []);
  const unused = Object.keys(locales.en).filter((k) => !keys.has(k));
  assert.deepEqual(unused, [], 'kullanılmayan anahtarlar');
});

test('no hard-coded English UI text is left in the scripts', () => {
  const banned = [
    "'Saved ✓'",
    "'Save'",
    "'Connected'",
    "'App Offline'",
    "'Open App'",
    "'Failed'",
    "'Save Current Tab'",
    "'Sending...'",
    'Desktop app is not running'
  ];
  for (const [file, src] of sources.filter(([f]) => f.endsWith('.js'))) {
    for (const s of banned) assert.ok(!src.includes(s), `${file} içinde sabit metin: ${s}`);
  }
});

test('the app gets the browser language for its refusal reason (QA 1.2.1 F1)', () => {
  const background = sources.find(([f]) => f === 'background.js')[1];
  assert.match(background, /lang:\s*chrome\.i18n\.getUILanguage\(\)/);
});

test('the popup job list shows platform names, not internal keys (QA 1.2.1 F2)', () => {
  const popup = sources.find(([f]) => f === 'popup.js')[1];
  assert.ok(!/\|\|\s*j\.platform\b/.test(popup), 'ham platform anahtarı gösteriliyor');
  // Run popup.js's own mapping (it is a browser script, so take the two declarations out and evaluate them).
  const snippet = popup.match(/const PLATFORM_NAMES[\s\S]*?\nfunction platformName\([\s\S]*?\n\}/);
  assert.ok(snippet, 'platformName popup.js içinde bulunamadı');
  const platformName = vm.runInNewContext(`${snippet[0]}; platformName`);
  assert.equal(platformName('twitter'), 'X');
  assert.equal(platformName('tiktok'), 'TikTok');
  assert.equal(platformName('instagram'), 'Instagram');
  assert.equal(platformName('youtube'), 'YouTube');
  assert.equal(platformName('reddit'), 'Reddit');
  assert.equal(platformName(undefined), '');
});
