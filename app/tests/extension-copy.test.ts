import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { syncExtensionFolder } from '../electron/extension-copy';

let root: string;
let src: string;
let dest: string;

function write(dir: string, rel: string, content: string) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function manifest(version: string) {
  return JSON.stringify({ manifest_version: 3, name: 'VaultClip', version });
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-extcopy-'));
  src = path.join(root, 'resources', 'extension');
  dest = path.join(root, 'userData', 'extension');
  write(src, 'manifest.json', manifest('1.2.1'));
  write(src, 'content.js', 'content v2');
  write(src, path.join('_locales', 'tr', 'messages.json'), '{"save":{"message":"Kaydet"}}');
  write(src, path.join('icons', 'icon16.png'), 'png');
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('syncExtensionFolder (VC-004)', () => {
  it('copies the bundled extension, subfolders included, on first run', () => {
    expect(syncExtensionFolder(src, dest)).toBe('copied');
    expect(fs.readFileSync(path.join(dest, 'manifest.json'), 'utf-8')).toBe(manifest('1.2.1'));
    expect(fs.readFileSync(path.join(dest, '_locales', 'tr', 'messages.json'), 'utf-8')).toContain('Kaydet');
    expect(fs.existsSync(path.join(dest, 'icons', 'icon16.png'))).toBe(true);
  });

  it('leaves an identical copy alone (no writes)', () => {
    syncExtensionFolder(src, dest);
    const before = fs.statSync(path.join(dest, 'content.js')).mtimeMs;
    expect(syncExtensionFolder(src, dest)).toBe('current');
    expect(fs.statSync(path.join(dest, 'content.js')).mtimeMs).toBe(before);
  });

  it('repairs changed or truncated files even when the version did not change', () => {
    syncExtensionFolder(src, dest);
    write(src, 'content.js', 'changed without a version bump');
    write(dest, path.join('_locales', 'tr', 'messages.json'), '');
    expect(syncExtensionFolder(src, dest)).toBe('refreshed');
    expect(fs.readFileSync(path.join(dest, 'content.js'), 'utf-8')).toBe('changed without a version bump');
    expect(fs.readFileSync(path.join(dest, '_locales', 'tr', 'messages.json'), 'utf-8')).toContain('Kaydet');
  });

  it('refreshes in place when the app ships a new version and drops files it no longer has', () => {
    write(dest, 'manifest.json', manifest('1.2.0'));
    write(dest, 'content.js', 'content v1');
    write(dest, 'old-script.js', 'removed in 1.2.1');
    const destInode = fs.statSync(dest).ino;
    expect(syncExtensionFolder(src, dest)).toBe('refreshed');
    expect(fs.readFileSync(path.join(dest, 'content.js'), 'utf-8')).toBe('content v2');
    expect(fs.readFileSync(path.join(dest, 'manifest.json'), 'utf-8')).toBe(manifest('1.2.1'));
    expect(fs.existsSync(path.join(dest, 'old-script.js'))).toBe(false);
    // Same folder object: the browser's loaded path stays valid.
    expect(fs.statSync(dest).ino).toBe(destInode);
  });

  it('repairs a copy with a missing file even when the version matches', () => {
    syncExtensionFolder(src, dest);
    fs.rmSync(path.join(dest, '_locales'), { recursive: true });
    expect(syncExtensionFolder(src, dest)).toBe('refreshed');
    expect(fs.existsSync(path.join(dest, '_locales', 'tr', 'messages.json'))).toBe(true);
  });

  it('never writes or deletes through a junction inside the folder', () => {
    const outside = path.join(root, 'outside');
    write(outside, 'keep.txt', 'sentinel');
    syncExtensionFolder(src, dest);
    fs.rmSync(path.join(dest, '_locales'), { recursive: true });
    fs.symlinkSync(outside, path.join(dest, '_locales'), 'junction');
    expect(() => syncExtensionFolder(src, dest)).toThrow(/link/);
    expect(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf-8')).toBe('sentinel');
    expect(fs.existsSync(path.join(outside, 'tr'))).toBe(false);
  });

  it('refuses a destination that is itself a junction', () => {
    const outside = path.join(root, 'outside');
    write(outside, 'keep.txt', 'sentinel');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.symlinkSync(outside, dest, 'junction');
    expect(() => syncExtensionFolder(src, dest)).toThrow(/plain folder/);
    expect(fs.readdirSync(outside)).toEqual(['keep.txt']);
  });

  it('throws when the bundled extension has no manifest, and touches nothing', () => {
    fs.rmSync(path.join(src, 'manifest.json'));
    expect(() => syncExtensionFolder(src, dest)).toThrow(/manifest/);
    expect(fs.existsSync(dest)).toBe(false);
  });
});
