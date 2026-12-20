// The folder a site routes its languages through when it builds every language from one page file: `[lang]`,
// `[...lang]`, `[locale]` or `[...locale]` at the top of the pages folder. It is no part of what a page is, so the
// app reads past it wherever it asks what a page is called, which page is the homepage and where a new page goes.
// Shared because the renderer (names, the Pages panel, routes) and main (deleting, creating) must agree on it.

const LOCALE_PARAMETER = /^\[(?:\.\.\.)?(?:lang|locale)\]$/i;
const REST = /^\[\.\.\./;

/** Whether a route segment or a pages folder is the parameter a site routes its languages through. */
export function isLocaleParameter(segment: string): boolean {
  return LOCALE_PARAMETER.test(segment);
}

/** Whether a language parameter may take nothing (`[...lang]`): the default language then sits at the root. */
export function isRestLocaleParameter(segment: string): boolean {
  return LOCALE_PARAMETER.test(segment) && REST.test(segment);
}

/** The parameter's name as the page reads it from `Astro.params`: `lang` of `[...lang]`. */
export function localeParameterName(segment: string): string | undefined {
  return LOCALE_PARAMETER.test(segment) ? segment.replace(/^\[(?:\.\.\.)?/, '').replace(/\]$/, '') : undefined;
}

/** The language parameter folder a page or folder path sits under, if its first folder is one. */
export function localeParameterFolderOf(rel: string): string | undefined {
  const cut = rel.indexOf('/');
  const first = cut < 0 ? undefined : rel.slice(0, cut);
  return first !== undefined && isLocaleParameter(first) ? first : undefined;
}
