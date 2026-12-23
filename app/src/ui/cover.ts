// The page of the in-app browser is drawn by the system above everything the window draws. While a menu
// or the clip view is open it has to step aside.
import { useEffect, useSyncExternalStore } from 'react';

let covers = 0;
const listeners = new Set<() => void>();

function change(by: number): void {
  covers += by;
  for (const cb of listeners) cb();
}

export function useCover(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    change(1);
    return () => change(-1);
  }, [active]);
}

export function useCovered(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => covers > 0
  );
}
