// "Launch at startup" (Settings). Electron registers `process.execPath` by default. In the Portable
// exe that is the unpacked copy in `%TEMP%\ns<random>.tmp\app\VaultClip.exe`: a new folder on every
// launch, deleted when the app closes (VC-054 also sweeps what is left). The login entry then
// pointed at a file that no longer exists and nothing started. The Portable stub reports the exe the
// user actually has in PORTABLE_EXECUTABLE_FILE; that path is registered instead. Turning the option
// off removes the entry by its name, whatever path it had.
export interface LoginItemOptions {
  openAtLogin: boolean;
  path?: string;
}

export function loginItemOptions(openAtLogin: boolean, env: NodeJS.ProcessEnv = process.env): LoginItemOptions {
  const portableExe = env.PORTABLE_EXECUTABLE_FILE;
  return portableExe ? { openAtLogin, path: portableExe } : { openAtLogin };
}
