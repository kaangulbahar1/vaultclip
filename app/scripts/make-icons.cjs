// VaultClip ikon üreticisi: SVG çizimlerinden PNG/ICO ve gömülü ikon verisi üretir.
// Çalıştırma: app dizininde `npx electron scripts/make-icons.cjs`.
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const appRoot = path.resolve(__dirname, '..');

// SVG dosyasını istenen boyutta şeffaf PNG data URL'sine çevirir.
async function renderSvgToDataUrl(webContents, svgRelativePath, size) {
  const svg = fs.readFileSync(path.join(appRoot, svgRelativePath), 'utf8');
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  const script = `new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = ${size};
        canvas.height = ${size};
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, ${size}, ${size});
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('SVG yüklenemedi: ${svgRelativePath}'));
    img.src = ${JSON.stringify(dataUrl)};
  })`;
  return webContents.executeJavaScript(script, true);
}

function dataUrlToBuffer(dataUrl) {
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
}

// App Store, saydamlık kanalı olan simgeyi (hepsi dolu olsa da) kabul etmez: aynı resim, kanalsız.
function opaquePng(dataUrl) {
  const image = nativeImage.createFromDataURL(dataUrl);
  const { width, height } = image.getSize();
  const bgra = image.toBitmap();
  const rows = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0, to = 0; y < height; y += 1) {
    to += 1; // satır süzgeci: yok
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4;
      rows[to++] = bgra[from + 2];
      rows[to++] = bgra[from + 1];
      rows[to++] = bgra[from];
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// PNG gömdü içeren ICO dosyasını elle oluşturur.
function buildIco(pngBySize, sizes) {
  const directorySize = 6;
  const entrySize = 16;
  const header = Buffer.alloc(directorySize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);

  const entries = [];
  let offset = directorySize + entrySize * sizes.length;
  for (const size of sizes) {
    const png = pngBySize.get(size);
    const entry = Buffer.alloc(entrySize);
    const dimension = size === 256 ? 0 : size;
    entry.writeUInt8(dimension, 0);
    entry.writeUInt8(dimension, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...entries, ...sizes.map((size) => pngBySize.get(size))]);
}

function writeOutput(relativePath, data) {
  const fullPath = path.resolve(appRoot, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, data);
  console.log(`yazıldı: ${relativePath} (${data.length})`);
}

async function main() {
  await app.whenReady();

  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      offscreen: false
    }
  });
  await win.loadURL('about:blank');

  // 32 px altı küçük çizimi, üstü büyük çizimi kullanır.
  const render = (size) =>
    renderSvgToDataUrl(win.webContents, size < 32 ? 'build/icon-small.svg' : 'build/icon.svg', size);

  const icoSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
  const pngBySize = new Map();
  for (const size of icoSizes) {
    pngBySize.set(size, dataUrlToBuffer(await render(size)));
  }
  writeOutput('build/icon.ico', buildIco(pngBySize, icoSizes));

  const icon512 = dataUrlToBuffer(await render(512));
  writeOutput('build/icon.png', icon512);
  const macIcon = await renderSvgToDataUrl(win.webContents, 'build/icon-mac.svg', 1024);
  writeOutput('build/icon-mac.png', dataUrlToBuffer(macIcon));

  // Phones round the corners themselves: a full square, no transparency.
  writeOutput('phone/public/phone-icon.png', dataUrlToBuffer(await renderSvgToDataUrl(win.webContents, 'build/icon-phone.svg', 512)));
  writeOutput('../mobile/ios/VaultClip/Assets.xcassets/AppIcon.appiconset/icon-1024.png', opaquePng(await renderSvgToDataUrl(win.webContents, 'build/icon-phone.svg', 1024)));

  const extension16 = pngBySize.get(16);
  const extension32 = pngBySize.get(32);
  const extension48 = pngBySize.get(48);
  const extension128 = pngBySize.get(128);
  writeOutput('../extension/icons/icon16.png', extension16);
  writeOutput('../extension/icons/icon32.png', extension32);
  writeOutput('../extension/icons/icon48.png', extension48);
  writeOutput('../extension/icons/icon128.png', extension128);

  const tray16DataUrl = await render(16);
  const tray32DataUrl = await render(32);
  const window256DataUrl = await render(256);
  // macOS menu bar: black on transparent, used as a template image so the system tints it.
  const trayMac18DataUrl = await renderSvgToDataUrl(win.webContents, 'build/tray-mac.svg', 18);
  const trayMac36DataUrl = await renderSvgToDataUrl(win.webContents, 'build/tray-mac.svg', 36);
  const iconDataModule = [
    '// Bu dosya scripts/make-icons.cjs ile üretilir; elle düzenleme.',
    `export const TRAY_ICON_16 = '${tray16DataUrl}';`,
    `export const TRAY_ICON_32 = '${tray32DataUrl}';`,
    `export const WINDOW_ICON_256 = '${window256DataUrl}';`,
    `export const TRAY_MAC_18 = '${trayMac18DataUrl}';`,
    `export const TRAY_MAC_36 = '${trayMac36DataUrl}';`,
    ''
  ].join('\n');
  writeOutput('electron/iconData.ts', Buffer.from(iconDataModule, 'utf8'));

  app.quit();
}

main().catch((err) => {
  console.error(err);
  app.exit(1);
});
