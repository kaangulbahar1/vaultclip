import fs from 'node:fs';
import path from 'node:path';

// VC-004: the browser loads the unpacked extension from a folder the user picks once. The packaged
// app keeps its copy in resources/extension, but the Portable exe unpacks resources into a temp dir
// that is deleted when the app closes, so the browser lost the extension. The app now keeps a copy
// in <userData>/extension (which survives) and refreshes it when the bundled version changes.

export type ExtensionSyncResult = 'copied' | 'refreshed' | 'current';

function listFiles(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(path.relative(base, full));
  }
  return out;
}

function manifestVersion(dir: string): string | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf-8')) as { version?: unknown };
    return typeof parsed.version === 'string' ? parsed.version : null;
  } catch {
    return null;
  }
}

// Makes dest a copy of src. Nothing is written when dest already has the same manifest version and
// every file of src. Otherwise files are overwritten in place (never delete-then-copy: the browser
// has this folder loaded), files that src no longer has are removed, and manifest.json is written
// last, so an interrupted copy still shows the old version and is redone on the next start.
export function syncExtensionFolder(src: string, dest: string): ExtensionSyncResult {
  const srcVersion = manifestVersion(src);
  if (!srcVersion) throw new Error(`Bundled extension has no readable manifest: ${src}`);
  const files = listFiles(src);
  const destVersion = manifestVersion(dest);
  const complete = files.every((rel) => fs.existsSync(path.join(dest, rel)));
  if (destVersion === srcVersion && complete) return 'current';

  fs.mkdirSync(dest, { recursive: true });
  const wanted = new Set(files.map((rel) => rel.toLowerCase()));
  for (const rel of listFiles(dest)) {
    if (!wanted.has(rel.toLowerCase())) fs.rmSync(path.join(dest, rel), { force: true });
  }
  const ordered = [...files.filter((rel) => rel !== 'manifest.json'), 'manifest.json'];
  for (const rel of ordered) {
    const target = path.join(dest, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(src, rel), target);
  }
  return destVersion === null ? 'copied' : 'refreshed';
}
