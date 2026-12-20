// Whether a site address is one a page's route pattern serves, as Astro reads the pattern: `[name]` takes exactly
// one segment, `[...name]` takes none, one or several, wherever it stands in the pattern (`/[...lang]/about` serves
// both `/about` and `/en/about`), and every other segment must match as written. It lives in the lowest layer
// because the canvas (which page did a followed link land on), the link field (which entries are a template's) and
// the Pages panel (which folders stand for the site's language) all read routes, and they must read them alike.
//
// A parameter that stands for the site's language is the one case with more to say. A site that builds one page file
// for every language routes it through a folder named `[lang]`, `[...lang]`, `[locale]` or `[...locale]`. When the
// site's languages are known, that parameter takes a language's folder and nothing else, and a rest parameter takes
// it whenever the address starts with one: `/en` is the home page in English, not the page `en` in the default
// language. Without that, `/en` fits `/[...lang]/[page]` as well as `/[...lang]`, and nothing says which is meant.
import { assert } from '../../shared/core/assert';

const LOCALE_PARAMETER = /^\[(?:\.\.\.)?(?:lang|locale)\]$/i;
const REST_PARAMETER = /^\[\.\.\.[^\]]+\]$/;
const NAMED_PARAMETER = /^\[[^\]]+\]$/;

/** What is known of the site's languages when a route is read: the folders its config names (`en`, `de`). */
export interface RouteLocales {
  readonly folders: readonly string[];
}

/** No language is known: a `[lang]` parameter is read as any other parameter. */
export const NO_ROUTE_LOCALES: RouteLocales = { folders: [] };

/** Whether a route segment or a pages folder is the parameter a site routes its languages through. */
export function isLocaleParameter(segment: string): boolean {
  return LOCALE_PARAMETER.test(segment);
}

/** Whether a segment is one of the site's language folders, as its config names them (case is not told apart). */
export function isLocaleFolderName(segment: string, locales: RouteLocales): boolean {
  const wanted = segment.toLowerCase();
  return locales.folders.some((folder) => folder.toLowerCase() === wanted);
}

/** An address or a pattern as its segments: `/` has none. Undefined for what is no site path (`about`, `/a//b`). */
export function routeSegments(route: string): readonly string[] | undefined {
  if (!route.startsWith('/')) {
    return undefined;
  }
  const trimmed = route.replace(/\/+$/, '');
  if (trimmed === '') {
    return [];
  }
  const segments = trimmed.split('/').slice(1);
  return segments.some((segment) => segment === '') ? undefined : segments;
}

/**
 * Whether `path` is an address the pattern serves. With the site's languages given, a language parameter in the
 * pattern takes only a language folder; with none (`NO_ROUTE_LOCALES`) it is a parameter like any other.
 */
export function routeFitsPattern(path: string, pattern: string, locales: RouteLocales): boolean {
  const have = routeSegments(path);
  const want = routeSegments(pattern);
  if (have === undefined) {
    return false;
  }
  if (want === undefined) {
    return false;
  }
  // The positions in the address the pattern read so far can have reached: at most one per segment and the end.
  let reached: ReadonlySet<number> = new Set([0]);
  for (const segment of want) {
    const next = new Set<number>();
    for (const position of reached) {
      for (const after of positionsAfter(segment, have, position, locales)) {
        next.add(after);
      }
    }
    assert(next.size <= have.length + 1, 'A pattern reaches each position of the address at most once');
    reached = next;
  }
  return reached.has(have.length);
}

// Where the address can be after `segment` of the pattern is read from `position`.
function positionsAfter(segment: string, have: readonly string[], position: number, locales: RouteLocales): readonly number[] {
  const actual = have[position];
  const localized = locales.folders.length > 0 && isLocaleParameter(segment);
  if (REST_PARAMETER.test(segment)) {
    if (localized) {
      // The language's folder when the address has one here, else nothing: the default language without a folder.
      return actual !== undefined && isLocaleFolderName(actual, locales) ? [position + 1] : [position];
    }
    return Array.from({ length: have.length - position + 1 }, (_unused, taken) => position + taken);
  }
  if (actual === undefined) {
    return [];
  }
  if (NAMED_PARAMETER.test(segment)) {
    return localized && !isLocaleFolderName(actual, locales) ? [] : [position + 1];
  }
  return segment === actual ? [position + 1] : [];
}

/** How many segments of a pattern are written out rather than parameters: the more, the more specific the page. */
export function staticSegmentCount(pattern: string): number {
  const segments = routeSegments(pattern) ?? [];
  return segments.filter((segment) => !NAMED_PARAMETER.test(segment)).length;
}
