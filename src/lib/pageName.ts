import type { ScanPage } from '../../shared/properties/projectScan';
import { pathText } from '../../shared/core/boundary';
import { ENGLISH_TRANSLATE } from '../../shared/properties/i18n/englishTranslator';
import type { Translator } from '../../shared/properties/i18n/messageRef';
import { pageNameOf, type PageNames } from '../../shared/properties/pageOrder';
import { isLocaleFolderName, isLocaleParameter, NO_ROUTE_LOCALES, type RouteLocales } from './routePattern';

// The one source of a page's display name. It lives in the lowest layer because
// the Pages panel and the link field are separate features, and they must never
// disagree on what a page is called.
//
// A page's name is its own, as in Webflow, where a page has a Name apart from its
// SEO title: the name a person gave it (`.stacki/pages.json`, `names`), else one
// made from its file. It is never the `<title>` the page sends to search engines,
// which is written for them ("Component Kit – Example Ltd") and changes with them.

/**
 * What names a project's pages besides their files: the names a person gave, and the site's language folders. A
 * folder that only stands for the language (`[...lang]`, `en`) is not part of what a page is called.
 */
export interface PageNaming {
  /** Names by `.stacki/pages.json` key: a page file (`about.astro`) or a folder with a trailing slash (`blog/`). */
  readonly names: PageNames;
  /** The folders the site's config names for its languages; none for a site in one language. */
  readonly locales: RouteLocales;
}

/** A project nobody named anything in, in one language: every page is called after its file. */
export const NO_PAGE_NAMING: PageNaming = { names: {}, locales: NO_ROUTE_LOCALES };

export function pageDisplayName(page: Pick<ScanPage, 'name'>, naming: PageNaming = NO_PAGE_NAMING): string {
  return pageDisplayLabel(page, ENGLISH_TRANSLATE, naming);
}

/** The same name in the language on screen: "Home" and "Template" are words of the interface, the rest comes from the project. */
export function pageDisplayLabel(page: Pick<ScanPage, 'name'>, translate: Translator, naming: PageNaming): string {
  return pageNameOf(naming, page.name) ?? pageDefaultLabel(page.name, translate, naming);
}

/** What a page is called while nobody named it: the placeholder of its Name field, and its name once the field is emptied. */
export function pageDefaultLabel(name: string, translate: Translator, naming: PageNaming): string {
  const parts = pageSegments(name);
  const hidden = localeFolderOf(name, naming);
  const folders = parts.slice(hidden === undefined ? 0 : 1, -1);
  const base = stripPageExtension(parts.at(-1) ?? name);
  const folder = folders.at(-1);
  // The folder's own path, for the name a person may have given it.
  const folderRel = parts.slice(0, -1).join('/');
  if (/^index$/i.test(base)) {
    if (folder === undefined) {
      // The page at `/`, or at each language's root: `index.astro`, `[...lang]/index.astro`, `en/index.astro`.
      return translate('ui.page.home');
    }
    // `index` is the folder's own page, so it is called what the folder is; in a folder that is a parameter it is a template.
    const label = pageFolderLabel(folderRel, naming);
    return isParameter(folder) ? translate('ui.page.template', { name: label }) : label;
  }
  if (isParameter(base)) {
    // Template names explain the collection; file and route identities remain untouched. A template with no folder
    // of its own to be named after (`[page].astro`, `[...lang]/[page].astro`) is named after its parameter.
    return translate('ui.page.template', { name: folder === undefined ? pageFolderDisplayName(base) : pageFolderLabel(folderRel, naming) });
  }
  return pageFolderDisplayName(base);
}

/** What a folder is called: the name a person gave it, else one made from its own name. `rel` is its page-relative path. */
export function pageFolderLabel(rel: string, naming: PageNaming): string {
  const parts = pageSegments(rel);
  return pageNameOf(naming, rel + '/') ?? pageFolderDisplayName(parts.at(-1) ?? rel);
}

/** A name made from a file or folder name: `early-access` is "Early Access", and a parameter is called by its name (`[slug]` is "Slug"). */
export function pageFolderDisplayName(name: string): string {
  pathText(name);
  const plain = name.replace(/^\[(?:\.\.\.)?([^\]]+)\]$/, '$1');
  const words = plain.split(/[-_\s]+/).filter((word) => word.length > 0);
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ') || name;
}

/**
 * The top-level folder of a page or folder path when that folder only stands for the site's language: the parameter
 * a site routes its languages through (`[lang]`, `[...lang]`, `[locale]`, `[...locale]`), or a folder named after one
 * of its languages (`en`). Such a folder is not drawn in the Pages panel and names nothing; its pages and folders
 * sit at the top level. Only the first folder is read: Astro puts a language first in an address.
 */
export function localeFolderOf(rel: string, naming: Pick<PageNaming, 'locales'>): string | undefined {
  const first = pageSegments(rel)[0];
  if (first === undefined || /\.(astro|mdx?)$/i.test(first)) {
    return undefined;
  }
  if (isLocaleParameter(first)) {
    return first;
  }
  return isLocaleFolderName(first, naming.locales) ? first : undefined;
}

/** A page or folder path as the Pages panel shows where it is: without the folder that only stands for the language. */
export function pageDisplayPath(rel: string, naming: Pick<PageNaming, 'locales'>): string {
  const parts = pageSegments(rel);
  return (localeFolderOf(rel, naming) === undefined ? parts : parts.slice(1)).join('/');
}

/**
 * A page's address as its row shows it. A page under a language parameter has a pattern for a route
 * (`/[...lang]/about`), and the parameter is the one part of it that says nothing about the page: the row shows
 * `/about`. A folder named after a language is part of a real address (`/en/about`) and stays.
 */
export function pageDisplayRoute(page: Pick<ScanPage, 'name' | 'route'>, naming: Pick<PageNaming, 'locales'>): string {
  const hidden = localeFolderOf(page.name, naming);
  if (hidden === undefined || !isLocaleParameter(hidden)) {
    return page.route;
  }
  const prefix = `/${hidden}`;
  if (page.route === prefix) {
    return '/';
  }
  return page.route.startsWith(`${prefix}/`) ? page.route.slice(prefix.length) : page.route;
}

export function stripPageExtension(base: string): string {
  return base.replace(/\.(astro|mdx?)$/i, '');
}

export function pageSegments(rel: string): readonly string[] {
  pathText(rel);
  const parts = rel.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error('Page tree: expected relative path segments');
  }
  return parts;
}

function isParameter(name: string): boolean {
  return /^\[(?:\.\.\.)?[^\]]+\]$/.test(name);
}
