// The language the canvas shows, for whoever edits text per language (translation texts on the canvas and in the
// Settings panel). The title bar's switcher knows it from the canvas's address and says it here; a live value, so only
// the few readers hear of a change and the shell does not render again for it. Undefined: the site is in one language,
// or the canvas shows no page yet.
import type { TranslationLocales } from '../../editor/translationText';
import { createLiveValue, type LiveValue } from '../../ui/liveValue';
import type { SiteLocale, SiteLocales } from './siteLocales';

const shown = createLiveValue<TranslationLocales | undefined>(undefined);

/** The site's languages as a dictionary may name them (code, then folder), the primary one, and the one shown. */
export function translationLocalesOf(site: SiteLocales, current: SiteLocale): TranslationLocales {
  return {
    all: site.locales.map((locale) => ({ code: locale.code, names: locale.code === locale.folder ? [locale.code] : [locale.code, locale.folder] })),
    primary: site.defaultCode,
    current: current.code,
  };
}

/** Says which language the canvas shows. The same languages said again notify no one. */
export function publishCanvasLocales(next: TranslationLocales | undefined): void {
  const known = shown.get();
  if (JSON.stringify(known) !== JSON.stringify(next)) {
    shown.set(next);
  }
}

/** Read with `useLiveValue`, or `get()` where the value is wanted once. Only `publishCanvasLocales` sets it. */
export const canvasLocales: LiveValue<TranslationLocales | undefined> = shown;
