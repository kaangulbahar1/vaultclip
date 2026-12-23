// The iOS and Android apps show this same page and add what a page cannot do: the share sheet and saving
// into the photo library. They are told things by message and answer through window.vaultclipShell.

type Message =
  /** This phone is not connected any more. */
  | { type: 'left' }
  /** The computer stopped answering; the app looks for it at its other addresses. */
  | { type: 'off' }
  | { type: 'save'; id: string; name: string; format: string };

interface ShellWindow extends Window {
  webkit?: { messageHandlers?: { vaultclip?: { postMessage(message: Message): void } } };
  VaultClipAndroid?: { post(message: string): void };
  vaultclipShell?: { saved(id: string, ok: boolean | null): void };
}

const w = window as unknown as ShellWindow;
const waiting = new Map<string, (ok: boolean | null) => void>();

export const inShell = (): boolean => Boolean(w.webkit?.messageHandlers?.vaultclip || w.VaultClipAndroid);

export function tell(message: Message): void {
  if (!inShell()) return;
  if (w.webkit?.messageHandlers?.vaultclip) w.webkit.messageHandlers.vaultclip.postMessage(message);
  else w.VaultClipAndroid?.post(JSON.stringify(message));
}

w.vaultclipShell = {
  saved(id, ok) {
    waiting.get(id)?.(ok);
    waiting.delete(id);
  }
};

/** Puts a clip into the phone: the app saves it to the photo library, a browser downloads it.
 *  `null`: the person closed the phone's own sheet without choosing a place. */
export function saveToPhone(id: string, name: string, format: string): Promise<boolean | null> {
  if (inShell()) {
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      tell({ type: 'save', id, name, format });
    });
  }
  const link = document.createElement('a');
  link.href = `/api/media/${id}?download`;
  link.download = '';
  document.body.appendChild(link);
  link.click();
  link.remove();
  return Promise.resolve(true);
}
