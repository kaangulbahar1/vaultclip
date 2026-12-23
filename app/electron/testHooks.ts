import { app } from 'electron';

/** Switches for automated tests. A packaged app ignores all of them. */
export function testHook(name: 'TRASH' | 'SALES' | 'PUBLIC_KEY' | 'ENGINE' | 'ENGINE_SOURCE' | 'PHONE_HOST'): string | undefined {
  // Unit tests load modules outside Electron, where there is no app.
  return !app || app.isPackaged ? undefined : process.env[`VAULTCLIP_TEST_${name}`];
}
