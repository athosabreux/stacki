// The site's languages and the one the canvas shows, for everything that reads or edits text per language: the title
// bar's switcher, translation texts on the canvas and in the Settings panel. One small store outside React, fed by the
// project window (`useCanvasLocalesSource`, mounted for as long as a project is open) and never by a view that may not
// be on screen: the languages are read from the Config screen's reply, again whenever the window is focused, and the
// address is set in a layout effect of the commit that changes the page, which runs before that commit's passive
// effects, so the catalog those effects rebuild for the new page reads the language of that page. Live values, so only the few readers hear of a change and the shell does not render for it.
import { useEffect, useLayoutEffect } from 'react';
import { parseIpcPayload } from '../../../shared/ipc/ipcPayloads';
import { parseConfigOptionsState, parseConfigResult } from '../../../shared/properties/configOptions/configOptionsReplies';
import type { TranslationLocales } from '../../editor/translationText';
import { onWindowReturn } from '../../lib/windowReturn';
import { createLiveValue, type LiveValue } from '../../ui/liveValue';
import { setPageLocales } from '../../lib/pageNamingStore';
import { localeFoldersOf, localeOfRoute, siteLocalesOf, siteRouteOf, type SiteLocale, type SiteLocales } from './siteLocales';

/** What the canvas shows of a multilingual site: its languages, the page's route without the site's base, and that page's language. */
export interface CanvasSite {
  readonly site: SiteLocales;
  readonly route: string;
  readonly current: SiteLocale;
}

const sites = createLiveValue<SiteLocales | undefined>(undefined);
const shown = createLiveValue<CanvasSite | undefined>(undefined);
const locales = createLiveValue<TranslationLocales | undefined>(undefined);
let pathname: string | undefined;

/** The site's languages as a dictionary may name them (code, then folder), the primary one, and the one shown. */
export function translationLocalesOf(site: SiteLocales, current: SiteLocale): TranslationLocales {
  return {
    all: site.locales.map((locale) => ({ code: locale.code, names: locale.code === locale.folder ? [locale.code] : [locale.code, locale.folder] })),
    primary: site.defaultCode,
    current: current.code,
  };
}

/** What a site and a canvas address say together; undefined for a site in one language or a canvas with no page. */
export function canvasSiteOf(site: SiteLocales | undefined, address: string | undefined): CanvasSite | undefined {
  if (site === undefined || address === undefined) {
    return undefined;
  }
  const route = siteRouteOf(address, site);
  return { site, route, current: localeOfRoute(route, site) };
}

// Both values are derived from the site and the address; equal content keeps the value it had, so readers are told
// of a change of language and not of every render.
function derive(): void {
  const next = canvasSiteOf(sites.get(), pathname);
  if (JSON.stringify(shown.get()) !== JSON.stringify(next)) {
    shown.set(next);
  }
  const nextLocales = next === undefined ? undefined : translationLocalesOf(next.site, next.current);
  if (JSON.stringify(locales.get()) !== JSON.stringify(nextLocales)) {
    locales.set(nextLocales);
  }
}

/** Sets the site's languages (undefined: one language, or a config that cannot be read). */
export function setCanvasSite(site: SiteLocales | undefined): void {
  sites.set(site);
  // A folder that only stands for a language names no page and is not drawn in the Pages panel (src/lib/pageName.ts).
  setPageLocales(localeFoldersOf(site));
  derive();
}

/** Sets the address the canvas shows, as the path of its URL (undefined: no page). */
export function setCanvasAddress(address: string | undefined): void {
  pathname = address;
  derive();
}

/** The site's languages alone, whether or not the canvas shows a page: how a route is read (`routeLocalesOf`). */
export const canvasSiteLocales: LiveValue<SiteLocales | undefined> = sites;

/** The languages and the page's route, for the switcher. Read with `useLiveValue`. */
export const canvasSite: LiveValue<CanvasSite | undefined> = shown;

/** The languages as a dictionary names them, with the one shown. Read with `useLiveValue`, or `get()` for the value now. */
export const canvasLocales: LiveValue<TranslationLocales | undefined> = locales;

function pathOf(liveUrl: string | undefined): string | undefined {
  if (liveUrl === undefined) {
    return undefined;
  }
  try {
    return new URL(liveUrl).pathname;
  } catch {
    return undefined;
  }
}

/** Feeds the store for one open project: its languages, and the address the canvas shows as it changes. */
export function useCanvasLocalesSource(projectPath: string, liveUrl: string | undefined): void {
  useEffect(() => {
    let current = true;
    const read = async (): Promise<void> => {
      const reply = parseConfigResult(await window.avb.readConfigOptions(parseIpcPayload('config:read', { projectPath })), parseConfigOptionsState);
      if (current) {
        setCanvasSite(reply.ok ? siteLocalesOf(reply.value.options) : undefined);
      }
    };
    // A config that cannot be read is a site in one language as far as text goes; the Config screen says why.
    const readQuietly = (): void => {
      read().catch(() => {
        if (current) {
          setCanvasSite(undefined);
        }
      });
    };
    readQuietly();
    const stop = onWindowReturn(readQuietly);
    return () => {
      current = false;
      stop();
      setCanvasSite(undefined);
    };
  }, [projectPath]);
  const address = pathOf(liveUrl);
  // Before paint and before any passive effect of the same commit, so the catalog built for the new page reads its language.
  useLayoutEffect(() => setCanvasAddress(address), [address]);
  useEffect(() => () => setCanvasAddress(undefined), []);
}
