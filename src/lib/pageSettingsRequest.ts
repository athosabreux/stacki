// A request to open Page settings for a page, from outside the Pages panel (the gear in the title bar's page menu).
// The dialog belongs to the Pages panel, which may not be on screen when the gear is pressed; the request waits here
// until the panel takes it, once, so switching to the panel shows the dialog and a later visit does not.
import { useSyncExternalStore } from 'react';

let waiting: string | undefined;
let serial = 0;
const listeners = new Set<() => void>();

/** Asks the Pages panel to open Page settings for the page at `path` (a scan page's `path`). */
export function requestPageSettings(path: string): void {
  waiting = path;
  serial += 1;
  for (const listener of [...listeners]) {
    listener();
  }
}

/** The page waiting for its settings, taken so the dialog opens once. */
export function takePageSettingsRequest(): string | undefined {
  const taken = waiting;
  waiting = undefined;
  return taken;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function currentSerial(): number {
  return serial;
}

/** Counts every request, drawing the component again on each, so it can look for one to take. */
export function usePageSettingsRequests(): number {
  return useSyncExternalStore(subscribe, currentSerial, currentSerial);
}
