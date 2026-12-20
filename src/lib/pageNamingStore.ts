// What the open project's pages are called, for every list that names a page: the Pages panel, the title bar's page
// switcher and breadcrumb, the link field, the sitemap, pins and toasts. One small store outside React, in the lowest
// layer, because those are separate features that may not import each other and must never disagree on a name. Two
// sources feed it, each for as long as a project is open: the names a person gave (`.stacki/pages.json`, read and
// written by the Pages feature) and the site's language folders (astro.config `i18n`, read by the site-locales feature).
// A component reads it with `usePageNaming` and is drawn again when either changes; a function is handed the value.
import { useSyncExternalStore } from 'react';
import type { PageNames } from '../../shared/properties/pageOrder';
import { NO_PAGE_NAMING, type PageNaming } from './pageName';
import type { RouteLocales } from './routePattern';

let current: PageNaming = NO_PAGE_NAMING;
const listeners = new Set<() => void>();

function publish(next: PageNaming): void {
  // Equal content keeps the value it had, so a file read again on every window focus draws nothing again.
  if (JSON.stringify(next) === JSON.stringify(current)) {
    return;
  }
  current = next;
  for (const listener of [...listeners]) {
    listener();
  }
}

/** The names and language folders now. */
export function currentPageNaming(): PageNaming {
  return current;
}

/** Sets the names a person gave the project's pages and folders (`{}`: none, or no project). */
export function setPageNames(names: PageNames): void {
  publish({ names, locales: current.locales });
}

/** Sets the site's language folders (none: a site in one language, or no project). */
export function setPageLocales(locales: RouteLocales): void {
  publish({ names: current.names, locales });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The names and language folders now, drawing this component again when they change. */
export function usePageNaming(): PageNaming {
  // The third reader is for markup rendered without a DOM (tests, a static render): there is no other snapshot than the value now.
  return useSyncExternalStore(subscribe, currentPageNaming, currentPageNaming);
}
