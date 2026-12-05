import type { VaultClipAPI } from '../electron/preload';

declare global {
  interface Window {
    vaultclip: VaultClipAPI;
  }
}

export {};
