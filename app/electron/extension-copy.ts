import fs from 'node:fs';
import path from 'node:path';

// VC-004: the browser loads the unpacked extension from a folder the user picks once. The packaged
// app keeps its copy in resources/extension, but the Portable exe unpacks resources into a temp dir
// that is deleted when the app closes, so the browser lost the extension. The app now keeps a copy
// in <userData>/extension (which survives) and keeps it identical to the bundled one.

export type ExtensionSyncResult = 'copied' | 'refreshed' | 'current';

// Regular files only. Links and junctions are neither followed nor listed.
function listFiles(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(path.relative(base, full));
  }
  return out;
}

function lstatOrNull(p: string): fs.Stats | null {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
}

// Refuses to write through a symbolic link or junction anywhere from dest down to the file, so the
// copy can never land (or delete) outside dest.
function assertNoLinks(dest: string, rel: string): void {
  let current = dest;
  for (const part of ['', ...path.dirname(rel).split(path.sep).filter((p) => p && p !== '.')]) {
    current = part ? path.join(current, part) : current;
    const st = lstatOrNull(current);
    if (st && st.isSymbolicLink()) throw new Error(`Extension folder contains a link: ${current}`);
  }
  const fileStat = lstatOrNull(path.join(dest, rel));
  if (fileStat && !fileStat.isFile()) throw new Error(`Not a regular file: ${path.join(dest, rel)}`);
}

function sameContent(a: string, b: string): boolean {
  const st = lstatOrNull(b);
  if (!st || !st.isFile()) return false;
  return fs.readFileSync(a).equals(fs.readFileSync(b));
}

// Makes dest an exact copy of src (the extension is ~100 KB, so every start compares bytes: a
// truncated file or an extension change without a version bump is repaired too). Nothing is written
// when dest is already identical. Files are overwritten in place (never delete-then-copy: the browser
// has this folder loaded), manifest.json last, and files src no longer has are removed at the end,
// so an interrupted refresh is completed on the next start.
export function syncExtensionFolder(src: string, dest: string): ExtensionSyncResult {
  if (!fs.existsSync(path.join(src, 'manifest.json'))) {
    throw new Error(`Bundled extension has no manifest: ${src}`);
  }
  const destStat = lstatOrNull(dest);
  if (destStat && (destStat.isSymbolicLink() || !destStat.isDirectory())) {
    throw new Error(`Extension folder is not a plain folder: ${dest}`);
  }
  const hadManifest = lstatOrNull(path.join(dest, 'manifest.json')) !== null;
  const files = listFiles(src);
  const ordered = [...files.filter((rel) => rel !== 'manifest.json'), 'manifest.json'];
  let wrote = false;

  fs.mkdirSync(dest, { recursive: true });
  for (const rel of ordered) {
    const from = path.join(src, rel);
    const target = path.join(dest, rel);
    if (sameContent(from, target)) continue;
    assertNoLinks(dest, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(from, target);
    wrote = true;
  }

  const wanted = new Set(files.map((rel) => rel.toLowerCase()));
  for (const rel of listFiles(dest)) {
    if (wanted.has(rel.toLowerCase())) continue;
    assertNoLinks(dest, rel);
    fs.rmSync(path.join(dest, rel), { force: true });
    wrote = true;
  }

  if (!hadManifest) return 'copied';
  return wrote ? 'refreshed' : 'current';
}
