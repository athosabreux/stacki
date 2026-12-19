// The languages a site is built in, read from its astro.config `i18n` block, and the address of the page on the
// canvas in each of them. Webflow's locale switcher is the model: the person picks a language in the title bar and
// the same page opens in it. Astro writes each language's pages under a folder named after it (`/en/about`), except
// the default language, which sits at the root unless `routing.prefixDefaultLocale` is set. A language may also be
// written as `{ path: 'spanish', codes: ['es', 'es-CR'] }`: its folder is the path and its first code names it.
// Nothing here reads files or calls the main process; the Config screen's reply is what it is given.
import { assert } from '../../../shared/core/assert';
import type { OptionView } from '../../../shared/properties/configOptions/configOptionsContract';
import type { ConfigLiteral } from '../../../shared/properties/configOptions/optionTypes';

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
}

const SEGMENT = /^[\w-]+$/;

/** The site's languages from the Config options, or undefined when it is not built in two or more. */
export function siteLocalesOf(options: readonly OptionView[]): SiteLocales | undefined {
  const value = (id: string): ConfigLiteral | undefined => {
    const view = options.find((option) => option.id === id);
    return view?.state === 'value' ? view.value : undefined;
  };
  const locales = localesOf(value('i18n.locales'));
  const defaultCode = value('i18n.defaultLocale');
  if (locales.length < 2) {
    return undefined;
  } else if (typeof defaultCode === 'string' && locales.some((locale) => locale.code === defaultCode)) {
    return { locales, defaultCode, prefixDefault: prefixesDefault(options) };
  } else {
    return undefined;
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
  const trailing = route.length > 1 && route.endsWith('/') && joined !== '' ? '/' : '';
  return `/${joined}${trailing}`;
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

// `routing: { prefixDefaultLocale: true }`, whether read as a value or only as code. 'manual' routing leaves the
// folders to the site, which Astro's own default (no prefix) describes best.
function prefixesDefault(options: readonly OptionView[]): boolean {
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

function firstSegment(route: string): string {
  return route.split('/').find((segment) => segment !== '') ?? '';
}

/** The language's own name ("Deutsch", "English"), as Webflow lists them; its code where the platform knows no name. */
export function localeName(code: string): string {
  let name: string = code;
  try {
    name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
  } catch {
    name = code;
  }
  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
}
