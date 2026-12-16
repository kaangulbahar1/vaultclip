// App version for places outside the Electron main entry (bridge /health).
// Uses Electron's app.getVersion() when available; plain Node (unit tests) falls back to package.json.
import fs from 'node:fs';
import path from 'node:path';

let cached: string | null = null;

export function readAppVersion(): string {
  if (cached) return cached;
  try {
    // Lazy require: this module is also loaded by plain-Node unit tests, where 'electron' is only a path string.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { app?: { getVersion?: () => string } } | string;
    if (typeof electron === 'object' && electron.app?.getVersion) {
      cached = electron.app.getVersion();
      return cached;
    }
  } catch {
    // not running inside Electron
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf-8')) as {
      version?: string;
    };
    cached = pkg.version || '0.0.0';
  } catch {
    cached = '0.0.0';
  }
  return cached;
}
