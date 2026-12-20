// The languages a site is built in, read from its astro.config `i18n` block, and the address of the page on the
// canvas in each of them. Webflow's locale switcher is the model: the person picks a language in the title bar and
// the same page opens in it. Astro writes each language's pages under a folder named after it (`/en/about`), except
// the default language, which sits at the root unless `routing.prefixDefaultLocale` is set. A language may also be
// written as `{ path: 'spanish', codes: ['es', 'es-CR'] }`: its folder is the path and its first code names it.
// Nothing here reads files or calls the main process; the Config screen's reply is what it is given.
import { assert } from '../../../shared/core/assert';
import type { OptionView } from '../../../shared/properties/configOptions/configOptionsContract';
import type { ConfigLiteral } from '../../../shared/properties/configOptions/optionTypes';
import { NO_ROUTE_LOCALES, type RouteLocales } from '../../lib/routePattern';

/** One language of the site: the code that names it (`en`) and the folder its pages sit in (`en`). */
export interface SiteLocale {
  readonly code: string;
  readonly folder: string;
}

/** The site's languages in the order its config lists them, the default one, and whether that one has a folder. */
export interface SiteLocales {
  readonly locales: readonly SiteLocale[];
  readonly defaultCode: string;
  readonly prefixDefault: boolean;
  /** The site's `base` as a path prefix without a trailing slash (`/docs`), or `''` for a site at the root. */
  readonly base: string;
  /** Astro's `trailingSlash`: whether an address ends in a slash. `ignore` keeps what the address it came from did. */
  readonly trailingSlash: TrailingSlash;
}

export const TRAILING_SLASHES = ['always', 'never', 'ignore'] as const;
export type TrailingSlash = (typeof TRAILING_SLASHES)[number];

const SEGMENT = /^[\w-]+$/;

/** The site's languages from the Config options, or undefined when it is not built in two or more. */
export function siteLocalesOf(options: readonly OptionView[]): SiteLocales | undefined {
  const value = (id: string): ConfigLiteral | undefined => {
    const view = options.find((option) => option.id === id);
    return view?.state === 'value' ? view.value : undefined;
  };
  const locales = localesOf(value('i18n.locales'));
  const written = value('i18n.defaultLocale');
  // Astro matches `defaultLocale` against a language's path where it is written as `{ path, codes }`; a code is taken too.
  const primary =
    typeof written === 'string' ? (locales.find((locale) => locale.folder === written) ?? locales.find((locale) => locale.code === written)) : undefined;
  if (locales.length < 2) {
    return undefined;
  } else if (primary !== undefined) {
    return {
      locales,
      defaultCode: primary.code,
      prefixDefault: prefixesDefaultLocale(options),
      base: baseOf(value('base')),
      trailingSlash: trailingSlashOf(value('trailingSlash')),
    };
  } else {
    return undefined;
  }
}

/** A canvas address's path without the site's `base`: the route the site's own pages are written as. */
export function siteRouteOf(pathname: string, site: Pick<SiteLocales, 'base'>): string {
  if (site.base === '') {
    return pathname;
  } else if (pathname === site.base) {
    return '/';
  } else if (pathname.startsWith(`${site.base}/`)) {
    return pathname.slice(site.base.length);
  } else {
    return pathname;
  }
}

/** The language a route is written in: the one whose folder opens it, else the default one. */
export function localeOfRoute(route: string, site: SiteLocales): SiteLocale {
  const first = firstSegment(route);
  const own = site.locales.find((locale) => locale.folder === first);
  const fallback = site.locales.find((locale) => locale.code === site.defaultCode);
  if (own !== undefined) {
    return own;
  } else {
    assert(fallback !== undefined, 'The default language is one of the site’s languages');
    return fallback;
  }
}

/** The same page's route in another language: the language folder swapped, the rest of the path kept. */
export function routeInLocale(route: string, site: SiteLocales, target: SiteLocale): string {
  const current = localeOfRoute(route, site);
  const segments = route.split('/').filter((segment) => segment !== '');
  const rest = segments[0] === current.folder ? segments.slice(1) : segments;
  const isDefault = target.code === site.defaultCode;
  const folder = isDefault && !site.prefixDefault ? [] : [target.folder];
  const joined = [...folder, ...rest].join('/');
  if (joined === '') {
    return '/';
  }
  // A page that had no folder to show its slash by (`/`, the default language's root) takes it where the site always writes one.
  const kept = route.length > 1 && route.endsWith('/');
  const slashed = site.trailingSlash === 'always' ? true : site.trailingSlash === 'never' ? false : kept;
  return `/${joined}${slashed ? '/' : ''}`;
}

/**
 * The site's languages as a route reads them (src/lib/routePattern.ts): each language's folder and its code, since a
 * site that routes its languages itself through a `[lang]` parameter may write either. None for a site in one language.
 */
export function routeLocalesOf(site: SiteLocales | undefined): RouteLocales {
  if (site === undefined) {
    return NO_ROUTE_LOCALES;
  }
  return { folders: [...new Set(site.locales.flatMap((locale) => [locale.folder, locale.code]))] };
}

/**
 * The folders under the pages folder that only stand for a language: each language's folder, without the default
 * one when its pages sit at the root (a folder of that name is then an ordinary folder, as Astro reads it).
 */
export function localeFoldersOf(site: SiteLocales | undefined): RouteLocales {
  if (site === undefined) {
    return NO_ROUTE_LOCALES;
  }
  const folders = site.locales.filter((locale) => site.prefixDefault || locale.code !== site.defaultCode).map((locale) => locale.folder);
  return { folders };
}

type ConfigRecord = { readonly [key: string]: ConfigLiteral };

// `Array.isArray` does not narrow a readonly array out of a union, so the two shapes are told apart here.
function isConfigList(value: ConfigLiteral | undefined): value is readonly ConfigLiteral[] {
  return Array.isArray(value);
}

function isConfigRecord(value: ConfigLiteral | undefined): value is ConfigRecord {
  return typeof value === 'object' && !Array.isArray(value);
}

function localesOf(value: ConfigLiteral | undefined): readonly SiteLocale[] {
  if (!isConfigList(value)) {
    return [];
  }
  const out: SiteLocale[] = [];
  for (const item of value) {
    const locale = localeOf(item);
    if (locale !== undefined && !out.some((seen) => seen.folder === locale.folder)) {
      out.push(locale);
    }
  }
  return out;
}

function localeOf(item: ConfigLiteral): SiteLocale | undefined {
  if (typeof item === 'string') {
    return SEGMENT.test(item) ? { code: item, folder: item } : undefined;
  } else if (isConfigRecord(item)) {
    const folder = item['path'];
    const codes = item['codes'];
    const code = isConfigList(codes) ? codes.find((entry) => typeof entry === 'string') : undefined;
    if (typeof folder === 'string' && SEGMENT.test(folder)) {
      return { code: typeof code === 'string' ? code : folder, folder };
    } else {
      return undefined;
    }
  } else {
    return undefined;
  }
}

/**
 * `routing: { prefixDefaultLocale: true }`, whether read as a value or only as code. 'manual' routing leaves the
 * folders to the site, which Astro's own default (no prefix) describes best.
 */
export function prefixesDefaultLocale(options: readonly OptionView[]): boolean {
  const view = options.find((option) => option.id === 'i18n.routing');
  if (view === undefined) {
    return false;
  } else if (view.state === 'value') {
    const routing = view.value;
    if (isConfigRecord(routing)) {
      return routing['prefixDefaultLocale'] === true;
    } else {
      return false;
    }
  } else if (view.state === 'unset') {
    return false;
  } else {
    return /\bprefixDefaultLocale\s*:\s*true\b/.test(view.code);
  }
}

// `base: '/docs/'` and `base: 'docs'` both mean the prefix `/docs`; a base of `/` is none.
function baseOf(value: ConfigLiteral | undefined): string {
  if (typeof value !== 'string') {
    return '';
  }
  const segments = value.split('/').filter((segment) => segment !== '');
  return segments.length === 0 ? '' : `/${segments.join('/')}`;
}

function trailingSlashOf(value: ConfigLiteral | undefined): TrailingSlash {
  return TRAILING_SLASHES.find((choice) => choice === value) ?? 'ignore';
}

function firstSegment(route: string): string {
  return route.split('/').find((segment) => segment !== '') ?? '';
}

/**
 * The language's own name ("Deutsch", "English"), as Webflow lists them; its code where the platform knows no name.
 * A code written with an underscore (`pt_BR`) is read as the tag it means (`pt-BR`), and a code that is no language tag
 * at all is shown as it is written: nothing here throws for what a config holds.
 */
export function localeName(code: string): string {
  const tag = code.replaceAll('_', '-');
  try {
    const name = new Intl.DisplayNames([tag], { type: 'language' }).of(tag) ?? code;
    return name.charAt(0).toLocaleUpperCase(tag) + name.slice(1);
  } catch {
    return code;
  }
}
