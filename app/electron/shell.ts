import { BrowserWindow, Menu, nativeImage, nativeTheme, Tray, type MenuItemConstructorOptions } from 'electron';
import path from 'node:path';
import type { AppCommand, AppSettings } from '../shared/types';
import { TRAY_ICON_16, TRAY_ICON_32, TRAY_MAC_18, TRAY_MAC_36, WINDOW_ICON_256 } from './iconData';

// Window frame, menus and tray icon.

const isMac = process.platform === 'darwin';
export const TITLE_BAR_HEIGHT = 56;

const windowColors = () =>
  nativeTheme.shouldUseDarkColors ? { back: '#121614', symbol: '#eef1ec' } : { back: '#f7f8f6', symbol: '#14201b' };

function overlay(): Electron.TitleBarOverlayOptions {
  const { back, symbol } = windowColors();
  return { color: back, symbolColor: symbol, height: TITLE_BAR_HEIGHT - 1 };
}

export function newWindow(): BrowserWindow {
  return new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 920,
    minHeight: 640,
    backgroundColor: windowColors().back,
    title: 'VaultClip',
    icon: nativeImage.createFromDataURL(WINDOW_ICON_256),
    show: false,
    ...(isMac
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 19, y: 20 } }
      : { titleBarStyle: 'hidden' as const, titleBarOverlay: overlay() }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
}

/** Follows the theme setting; the window buttons on Windows are drawn by the system in our colours. */
export function applyTheme(theme: AppSettings['theme'], window: BrowserWindow | null): void {
  nativeTheme.themeSource = theme;
  repaintFrame(window);
}

export function repaintFrame(window: BrowserWindow | null): void {
  if (!window || window.isDestroyed()) return;
  window.setBackgroundColor(windowColors().back);
  if (!isMac) window.setTitleBarOverlay(overlay());
}

export function applyMenu(language: AppSettings['language'], send: (command: AppCommand) => void): void {
  const tr = language === 'tr';
  const t = (turkish: string, english: string) => (tr ? turkish : english);
  const go = (label: string, command: AppCommand, accelerator: string): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: () => send(command)
  });
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'VaultClip',
            submenu: [
              { role: 'about', label: t('VaultClip hakkında', 'About VaultClip') },
              { type: 'separator' },
              go(t('Ayarlar…', 'Settings…'), 'settings', 'Cmd+,'),
              { type: 'separator' },
              { role: 'hide', label: t("VaultClip'i gizle", 'Hide VaultClip') },
              { role: 'hideOthers', label: t('Diğerlerini gizle', 'Hide others') },
              { role: 'unhide', label: t('Tümünü göster', 'Show all') },
              { type: 'separator' },
              { role: 'quit', label: t("VaultClip'ten çık", 'Quit VaultClip') }
            ]
          } satisfies MenuItemConstructorOptions
        ]
      : []),
    {
      label: t('Düzen', 'Edit'),
      submenu: [
        { role: 'undo', label: t('Geri al', 'Undo') },
        { role: 'redo', label: t('Yinele', 'Redo') },
        { type: 'separator' },
        { role: 'cut', label: t('Kes', 'Cut') },
        { role: 'copy', label: t('Kopyala', 'Copy') },
        { role: 'paste', label: t('Yapıştır', 'Paste') },
        { role: 'selectAll', label: t('Tümünü seç', 'Select all') }
      ]
    },
    {
      label: t('Git', 'Go'),
      submenu: [
        go(t('Link yapıştır ya da ara', 'Paste a link or search'), 'search', 'CmdOrCtrl+K'),
        { type: 'separator' },
        go(t('Arşiv', 'Archive'), 'archive', 'CmdOrCtrl+1'),
        go(t('İndirmeler', 'Downloads'), 'downloads', 'CmdOrCtrl+2'),
        go(t('Gez', 'Browse'), 'browse', 'CmdOrCtrl+3'),
        go(t('Takip', 'Following'), 'follow', 'CmdOrCtrl+4'),
        go(t('Telefon', 'Phone'), 'phone', 'CmdOrCtrl+5'),
        ...(isMac ? [] : [go(t('Ayarlar', 'Settings'), 'settings', 'Ctrl+,')])
      ]
    },
    {
      label: t('Pencere', 'Window'),
      submenu: [
        { role: 'minimize', label: t('Küçült', 'Minimize') },
        { role: 'close', label: t('Kapat', 'Close') },
        { role: 'togglefullscreen', label: t('Tam ekran', 'Full screen') }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

export interface TrayActions {
  open: () => void;
  openFolder: () => void;
  toggleClipboard: () => void;
  quit: () => void;
}

function trayImage(): Electron.NativeImage {
  const image = nativeImage.createFromDataURL(isMac ? TRAY_MAC_18 : TRAY_ICON_16);
  image.addRepresentation({ scaleFactor: 2, dataURL: isMac ? TRAY_MAC_36 : TRAY_ICON_32 });
  // The macOS menu bar colours it itself, light or dark.
  if (isMac) image.setTemplateImage(true);
  return image;
}

export function createTray(actions: TrayActions): Tray {
  const tray = new Tray(trayImage());
  tray.setToolTip('VaultClip');
  // On macOS a click opens the menu, as everywhere in the menu bar.
  if (!isMac) tray.on('click', actions.open);
  return tray;
}

export function updateTrayMenu(tray: Tray, settings: AppSettings, actions: TrayActions): void {
  const tr = settings.language === 'tr';
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: tr ? "VaultClip'i aç" : 'Open VaultClip', click: actions.open },
      { label: tr ? 'Video klasörünü aç' : 'Open the video folder', click: actions.openFolder },
      { type: 'separator' },
      {
        label: tr ? 'Kopyaladığım linkleri kaydet' : 'Save links I copy',
        type: 'checkbox',
        checked: settings.autoWatchClipboard,
        click: actions.toggleClipboard
      },
      { type: 'separator' },
      { label: tr ? 'Çık' : 'Quit', click: actions.quit }
    ])
  );
}
