// VaultClip tarayıcı eklentisinin Edge üzerinde gerçek uygulama ve gerçek ağla uçtan uca testleri.
// Popup bağlantısını ve TikTok, Instagram, X sayfalarındaki Save butonuyla indirme akışını doğrular.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  repoRoot,
  edgePath,
  makeTempProfile,
  cleanupProfile,
  sweepStaleRoots,
  tempSnapshot,
  assertNoTempGrowth,
  launchApp,
  stopApp,
  stopEdge,
  findBridge,
  waitFor,
  Cdp,
  startEdge,
  findExtensionId,
  openTab,
  EXTENSION_ORIGIN_HEADERS
} from './lib/harness.mjs';

const APP_CDP_PORT = 39302;
const EDGE_PORT = 39222;
const TIKTOK_URL = 'https://www.tiktok.com/@khaby.lame/video/7255327059302419738';
const INSTAGRAM_URL = 'https://www.instagram.com/reel/Chunk8-jurw/';
const X_URL = 'https://x.com/MesoMax919/status/1575560063510810624';

const hasEdge = fs.existsSync(edgePath);
// The extension's texts follow the browser language (VC-002). The main Edge runs in Turkish, a second
// one in English; tests compare against the shipped messages.json, and states come from data-state.
const MESSAGES = Object.fromEntries(
  ['tr', 'en'].map((lang) => [
    lang,
    JSON.parse(fs.readFileSync(path.join(repoRoot, 'extension', '_locales', lang, 'messages.json'), 'utf-8'))
  ])
);
const text = (lang, key) => MESSAGES[lang][key].message;
const FAILED_STATES = ['failed', 'offline', 'timeout', 'rejected', 'nourl'];
if (!hasEdge) {
  console.log(`Microsoft Edge bulunamadı (${edgePath}); eklenti uçtan uca testleri atlanacak.`);
}

async function readPageState(page) {
  try {
    const state = await page.evaluate(`(() => {
      const btn = (Array.from(document.querySelectorAll('.vaultclip-btn')).find((b) => b.style.display !== 'none' && b.getBoundingClientRect().width > 0) || document.querySelector('.vaultclip-btn'));
      return {
        title: document.title || '',
        buttonText: btn ? (btn.textContent || '').trim() + ' [' + (btn.dataset.state || '?') + ']' : '(buton yok)',
        buttonTitle: btn ? (btn.title || '') : '',
        articles: document.querySelectorAll('article').length
      };
    })()`);
    return state || { title: '(okunamadı)', buttonText: '(okunamadı)', buttonTitle: '' };
  } catch {
    return { title: '(okunamadı)', buttonText: '(okunamadı)', buttonTitle: '' };
  }
}

describe(
  'VaultClip eklenti uçtan uca',
  { skip: !hasEdge ? `Microsoft Edge bulunamadı: ${edgePath}` : undefined },
  () => {
    let profile;
    let appProc;
    let appCdp;
    let bridge;
    let edge;
    let extensionId;
    let edgeExtensionDir;

    let tempBefore;

    before(async () => {
      sweepStaleRoots();
      tempBefore = tempSnapshot();
      profile = makeTempProfile('ext');
      const launched = launchApp({ userData: profile.userData, cdpPort: APP_CDP_PORT });
      appProc = launched.proc;
      appCdp = await Cdp.connectPage(
        APP_CDP_PORT,
        (target) =>
          target.type === 'page' &&
          typeof target.url === 'string' &&
          target.url.includes('index.html')
      );

      bridge = await findBridge(60000);
      await waitFor(
        async () => {
          try {
            const res = await fetch(`${bridge.base}/health`, {
              headers: EXTENSION_ORIGIN_HEADERS,
              signal: AbortSignal.timeout(3000)
            });
            if (!res.ok) return null;
            const data = await res.json();
            return data && data.app === 'VaultClip' && data.engineReady === true ? data : null;
          } catch {
            return null;
          }
        },
        { timeoutMs: 120000, intervalMs: 1000, label: 'eklenti testi engineReady=true' }
      );

      // With a packaged app, load the copy the app keeps in userData (VC-004: what "Eklenti klasörünü aç"
      // opens; the Portable exe has no lasting resources folder), not the source checkout.
      let extensionDir = path.join(repoRoot, 'extension');
      if (process.env.VAULTCLIP_EXE) {
        extensionDir = path.join(profile.userData, 'extension');
        await waitFor(() => fs.existsSync(path.join(extensionDir, 'manifest.json')), {
          timeoutMs: 15000,
          label: 'uygulamanın userData/extension kopyası'
        });
      }
      edgeExtensionDir = extensionDir;
      edge = startEdge({
        extensionDir,
        profileDir: path.join(profile.root, 'edge'),
        port: EDGE_PORT
      });
      extensionId = await findExtensionId(EDGE_PORT);
    });

    after(async () => {
      try {
        if (edge) await stopEdge(edge, EDGE_PORT);
      } catch {
        // yoksay
      }
      try {
        if (appCdp) appCdp.close();
      } catch {
        // yoksay
      }
      try {
        if (appProc) await stopApp(appProc);
      } catch {
        // yoksay
      }
      // VC-051: nothing of this run may stay in %TEMP%, also when a test failed.
      cleanupProfile(profile);
      assertNoTempGrowth(tempBefore);
    });

    // TikTok bazen video yerine genel "TikTok - Make Your Day" sayfası veriyor (buton 0x0 kalıyor).
    // X de girişsiz ziyaretçiye bazen gönderiyi hiç çizmiyor: başlık gelir ama 30+ sn tek `article` yok
    // (2026-12-17 sondasında görüldü; aynı sayfa bir sonraki açılışta düzgün geldi).
    // Tıklamadan önce bu durumlardan biri olursa sekme kapatılıp en çok 3 kez yeniden denenir; tıklamadan sonra deneme yok.
    async function runExtensionSave(opts) {
      for (let attempt = 1; ; attempt += 1) {
        try {
          return await runExtensionSaveOnce(opts);
        } catch (err) {
          if (err.retryable && attempt < 3) {
            console.log(`${opts.label}: ${err.retryReason}, yeniden deneniyor (${attempt}/3)`);
            await new Promise((resolve) => setTimeout(resolve, 5000));
            continue;
          }
          throw err;
        }
      }
    }

    async function runExtensionSaveOnce({ platform, url, expectedFolder, label }) {
      let page = null;
      let clicked = false;
      try {
        page = await openTab(EDGE_PORT, url);
        await waitFor(
          () =>
            page
              .evaluate(`Boolean((Array.from(document.querySelectorAll('.vaultclip-btn')).find((b) => b.style.display !== 'none' && b.getBoundingClientRect().width > 0) || document.querySelector('.vaultclip-btn')))`)
              .then((value) => value === true),
          {
            timeoutMs: 45000,
            intervalMs: 500,
            label: `${label} sayfasında .vaultclip-btn görünmesi`
          }
        );

        try {
          await waitFor(
            () =>
              page
                .evaluate(`(() => {
                  const now = Date.now();
                  const btn = (Array.from(document.querySelectorAll('.vaultclip-btn')).find((b) => b.style.display !== 'none' && b.getBoundingClientRect().width > 0) || document.querySelector('.vaultclip-btn'));
                  if (!btn || !window.__vcStableBtn || window.__vcStableBtn !== btn || !window.__vcStableBtn.isConnected) {
                    if (btn) {
                      window.__vcStableBtn = btn;
                      window.__vcStableSince = now;
                    } else {
                      window.__vcStableBtn = null;
                      window.__vcStableSince = 0;
                    }
                    return false;
                  }
                  return now - window.__vcStableSince >= 3000;
                })()`)
                .then((value) => value === true),
            {
              timeoutMs: 30000,
              intervalMs: 250,
              label: `${label} sayfasında .vaultclip-btn aynı düğüm olarak 3 sn sabit kalması`
            }
          );
        } catch {
          // süre dolarsa yine de tıkla
        }

        const hit = await page.evaluate(`(async () => {
          const btn = (Array.from(document.querySelectorAll('.vaultclip-btn')).find((b) => b.style.display !== 'none' && b.getBoundingClientRect().width > 0) || document.querySelector('.vaultclip-btn'));
          if (!btn) return { ok: false, kind: 'missing' };
          btn.scrollIntoView({ block: 'center', inline: 'center' });
          await new Promise((resolve) => setTimeout(resolve, 500));
          const rect = btn.getBoundingClientRect();
          const rectData = {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height
          };
          const viewport = { width: window.innerWidth, height: window.innerHeight };
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          if (
            !(rect.width > 0 && rect.height > 0) ||
            !(cx >= 0 && cx < window.innerWidth) ||
            !(cy >= 0 && cy < window.innerHeight)
          ) {
            return { ok: false, kind: 'notVisible', rect: rectData, viewport };
          }
          const el = document.elementFromPoint(cx, cy);
          const elTag = el ? el.tagName : '(yok)';
          const elClass = el
            ? (typeof el.className === 'string' ? el.className : (el.getAttribute('class') || ''))
            : '';
          if (!el || !(btn === el || btn.contains(el))) {
            return {
              ok: false,
              kind: 'covered',
              rect: rectData,
              viewport,
              cx,
              cy,
              elTag,
              elClass
            };
          }
          return {
            ok: true,
            rect: rectData,
            viewport,
            cx,
            cy,
            elTag,
            elClass
          };
        })()`);

        if (!hit) {
          throw new Error(`${label} Save butonu bulunamadı`);
        }
        if (hit.rect) {
          console.log(
            `${label} Save butonu rect=${JSON.stringify(hit.rect)} viewport=${hit.viewport.width}x${hit.viewport.height} elementFromPoint=${hit.elTag ? `${hit.elTag}.${hit.elClass}` : '(yok)'}`
          );
        }
        if (hit.kind === 'missing') {
          throw new Error(`${label} Save butonu bulunamadı`);
        }
        if (hit.kind === 'notVisible') {
          const err = new Error(
            `${label} Save butonu görünür değil: rect=${JSON.stringify(hit.rect)}, viewport=${hit.viewport.width}x${hit.viewport.height}`
          );
          // The site laid the post out without a sized video (seen on X, 2026-12-18); retried before any click.
          err.notVisible = true;
          throw err;
        }
        if (hit.kind === 'covered') {
          throw new Error(
            `${label} Save butonunun üstünde başka öğe var: ${hit.elTag}.${hit.elClass}`
          );
        }

        clicked = true;
        await page.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: hit.cx,
          y: hit.cy
        });
        await page.send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: hit.cx,
          y: hit.cy,
          button: 'left',
          clickCount: 1
        });
        await page.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: hit.cx,
          y: hit.cy,
          button: 'left',
          clickCount: 1
        });

        const savedState = await waitFor(
          async () => {
            const state = await page.evaluate(`(() => {
              const btns = Array.from(document.querySelectorAll('.vaultclip-btn'));
              return {
                present: btns.length > 0,
                buttons: btns.map((btn) => ({
                  text: (btn.textContent || '').trim(),
                  state: btn.dataset.state || '',
                  title: btn.title || ''
                }))
              };
            })()`);
            if (!state || !state.present) return null;
            const failed = state.buttons.find((b) => FAILED_STATES.includes(b.state));
            if (failed) {
              const err = new Error(
                `${label} eklenti butonu hata verdi: "${failed.text}" (title: ${failed.title || '(boş)'})`
              );
              err.fatal = true;
              throw err;
            }
            const saved = state.buttons.find((b) => b.state === 'saved');
            if (saved) return saved;
            return null;
          },
          { timeoutMs: 300000, intervalMs: 750, label: `${label} butonunun data-state=saved olması` }
        );
        assert.equal(savedState.text, text('tr', 'saved'), 'Save butonu Türkçe tarayıcıda Türkçe yazmalı');

        const libraryPath = path.join(profile.userData, 'library.json');
        const item = await waitFor(
          () => {
            try {
              if (!fs.existsSync(libraryPath)) return null;
              const parsed = JSON.parse(fs.readFileSync(libraryPath, 'utf-8'));
              if (!Array.isArray(parsed)) return null;
              return (
                parsed.find(
                  (entry) =>
                    entry && entry.source === 'extension' && entry.platform === platform
                ) || null
              );
            } catch {
              return null;
            }
          },
          {
            timeoutMs: 15000,
            intervalMs: 300,
            label: `library.json içinde ${label} extension kaydı`
          }
        );

        assert.equal(item.source, 'extension', `${label} kaydı extension kaynağından değil`);
        assert.equal(item.platform, platform, `${label} kaydının platformu hatalı: ${item.platform}`);
        assert.ok(fs.existsSync(item.filePath), `${label} dosyası yok: ${item.filePath}`);
        const stats = fs.statSync(item.filePath);
        assert.ok(stats.size > 0, `${label} dosyası boş: ${item.filePath}`);

        const expectedDir = path.join(profile.downloadRoot, expectedFolder);
        const rel = path.relative(expectedDir, item.filePath);
        assert.ok(
          rel && !rel.startsWith('..') && !path.isAbsolute(rel),
          `${label} dosyası beklenen klasörün altında değil: ${item.filePath} (beklenen: ${expectedDir})`
        );
      } catch (err) {
        const info = page
          ? await readPageState(page)
          : { title: '(sekme yok)', buttonText: '(yok)', buttonTitle: '' };
        // The app's own view of the job, so a stall can be placed: no job (click/bridge), queued or
        // fetching_info (metadata), downloading (yt-dlp), failed (site error).
        let appJob = '(okunamadı)';
        try {
          const jobs = (await appCdp.evaluate('window.vaultclip.getJobs()')) || [];
          const job = jobs.find((j) => j && j.platform === platform && j.source === 'extension');
          appJob = job
            ? `status=${job.status} progress=${job.progress} created=${job.createdAt} error=${job.error || '-'}`
            : `iş yok (uygulamada ${jobs.length} iş)`;
        } catch {
          // yoksay
        }
        const wrapped = new Error(
          `${label} Save butonu testi başarısız: ${err.message} | uygulamadaki iş: ${appJob} | buton metni: "${info.buttonText}", buton title: "${info.buttonTitle}", sayfa başlığı: "${info.title}"`
        );
        const genericTikTok = /make your day/i.test(String(info.title || ''));
        const xNotRendered = platform === 'twitter' && info.articles === 0;
        wrapped.retryable = !clicked && (genericTikTok || xNotRendered || Boolean(err.notVisible));
        wrapped.retryReason = genericTikTok
          ? 'genel "Make Your Day" sayfası geldi'
          : xNotRendered
            ? 'X gönderiyi çizmedi (article yok)'
            : 'Save butonu hiç görünür olmadı (video alanı çizilmedi)';
        throw wrapped;
      } finally {
        if (page) {
          try {
            page.close();
          } catch {
            // yoksay
          }
        }
      }
    }

    // Reads the popup's state and texts (VC-002: states in data-state, texts from _locales).
    async function readPopup(page) {
      return page.evaluate(`(() => {
        const pill = document.querySelector('#status-pill');
        const label = document.querySelector('#download-tab-btn .btn-label');
        return {
          uiLanguage: chrome.i18n.getUILanguage(),
          htmlLang: document.documentElement.lang,
          pillState: pill ? pill.dataset.state : '(yok)',
          pillText: pill ? (pill.textContent || '').trim() : '(yok)',
          buttonText: label ? (label.textContent || '').trim() : '(yok)',
          collectionLabel: (document.querySelector('label[for=collection-select]') || {}).textContent || ''
        };
      })()`);
    }

    // uiLang: what the browser runs in; lang: which messages.json the texts must come from.
    async function checkPopupConnected(port, id, lang, uiLang = lang) {
      const page = await openTab(port, `chrome-extension://${id}/popup.html`);
      try {
        let last = null;
        try {
          await waitFor(
            async () => {
              last = await readPopup(page);
              return last.pillState === 'connected';
            },
            { timeoutMs: 20000, intervalMs: 300, label: 'popup #status-pill data-state=connected' }
          );
        } catch (err) {
          throw new Error(`Popup bağlantı testi başarısız (${uiLang}): ${err.message} | durum: ${JSON.stringify(last)}`);
        }
        assert.ok(last.uiLanguage.toLowerCase().startsWith(uiLang), `tarayıcı dili ${uiLang} olmalı: ${last.uiLanguage}`);
        assert.ok(last.htmlLang.toLowerCase().startsWith(uiLang), `html lang ${uiLang} olmalı: ${last.htmlLang}`);
        assert.equal(last.pillText, text(lang, 'statusConnected'));
        assert.equal(last.buttonText, text(lang, 'saveTab'));
        assert.equal(last.collectionLabel.trim(), text(lang, 'labelCollection'));
      } finally {
        page.close();
      }
    }

    test('1. Popup bağlı (Türkçe tarayıcı: metinler Türkçe)', async () => {
      await checkPopupConnected(EDGE_PORT, extensionId, 'tr');
    });

    test('2. Save butonu — TikTok', async () => {
      await runExtensionSave({
        platform: 'tiktok',
        url: TIKTOK_URL,
        expectedFolder: path.join('TikTok', '@khaby.lame'),
        label: 'TikTok'
      });
    });

    test('3. Save butonu — Instagram', async () => {
      await runExtensionSave({
        platform: 'instagram',
        url: INSTAGRAM_URL,
        expectedFolder: path.join('Instagram', '@instagram'),
        label: 'Instagram'
      });
    });

    test('4. Save butonu — X', async () => {
      await runExtensionSave({
        platform: 'twitter',
        url: X_URL,
        expectedFolder: path.join('X-Twitter', '@MesoMax919'),
        label: 'X'
      });
    });

    // A non-video tab: the app refuses it with a reason in the BROWSER's language (QA 1.2.1 F1), no job row.
    // The app runs in Turkish here, so the English/German browsers check that the reason does not follow the app.
    async function checkRejectedTab(port, id, lang, reasonPattern) {
      // The popup page itself is the active tab here, so "Save Current Tab" sends a chrome-extension:// URL.
      const before = ((await appCdp.evaluate('window.vaultclip.getJobs()')) || []).length;
      const page = await openTab(port, `chrome-extension://${id}/popup.html`);
      try {
        // popup.js sends the active tab's URL: make sure that is this popup tab.
        await page.send('Page.bringToFront');
        await waitFor(
          () => page.evaluate(`(document.querySelector('#status-pill') || { dataset: {} }).dataset.state === 'connected'`),
          { timeoutMs: 20000, intervalMs: 300, label: 'popup bağlı' }
        );
        await page.evaluate(`document.querySelector('#download-tab-btn').click()`);
        let last = '';
        try {
          await waitFor(
            async () => {
              last = await page.evaluate(`(document.querySelector('#tab-msg') || {}).textContent || ''`);
              return reasonPattern.test(last);
            },
            { timeoutMs: 10000, intervalMs: 200, label: `açılır pencerede uygulamanın nedeni (${lang})` }
          );
        } catch (err) {
          throw new Error(`${err.message} | görünen neden: "${last}"`);
        }
        const state = await page.evaluate(`({
          btn: document.querySelector('#download-tab-btn').dataset.state,
          label: (document.querySelector('#download-tab-btn .btn-label') || {}).textContent || ''
        })`);
        assert.equal(state.btn, 'rejected', 'düğme reddedildi durumunu göstermeli');
        assert.equal(state.label.trim(), text(lang, 'cantSave'));
        const after = ((await appCdp.evaluate('window.vaultclip.getJobs()')) || []).length;
        assert.equal(after, before, 'reddedilen sekme iş satırı açmamalı');
      } finally {
        page.close();
      }
    }

    test('5. Video olmayan sekme: uygulamanın nedeni açılır pencerede görünür, iş açılmaz', async () => {
      await checkRejectedTab(EDGE_PORT, extensionId, 'tr', /video linki değil/);
    });

    // English browser, and a language the extension does not ship (German): both show English.
    for (const [index, uiLang] of [[6, 'en'], [7, 'de']]) {
      test(`${index}. ${uiLang} tarayıcı: popup metinleri ve uygulamanın ret nedeni İngilizce`, async () => {
        const port = EDGE_PORT + index - 4;
        const otherEdge = startEdge({
          extensionDir: edgeExtensionDir,
          profileDir: path.join(profile.root, `edge-${uiLang}`),
          port,
          lang: uiLang === 'en' ? 'en-US' : uiLang
        });
        try {
          const id = await findExtensionId(port);
          await checkPopupConnected(port, id, 'en', uiLang);
          await checkRejectedTab(port, id, 'en', /not a video link/);
        } finally {
          await stopEdge(otherEdge, port);
        }
      });
    }
  }
);
