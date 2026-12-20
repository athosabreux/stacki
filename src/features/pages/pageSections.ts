// The sections pages are listed in, after Webflow's Pages panel: "Pages" (what someone wrote one of, with its
// folders), "CMS collection pages" (a template a collection renders once per entry) and "Utility pages" (the
// pages a server shows on its own: 404, 500, password, offline). The Pages panel and the title bar's page menu
// list the same three, so a page sits in the same section in both.
//
// A folder that only stands for the site's language (`[...lang]`, `en`; localeFolderOf) says nothing about the
// page, so it is read past: `[...lang]/about.astro` is a page, `[...lang]/apartment/[slug].astro` is a template.
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import type { ScanPage } from '../../../shared/properties/projectScan';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { localeFolderOf, pageDisplayLabel, pageSegments, stripPageExtension, type PageNaming } from '../../lib/pageName';
import { countTreePages, type PageTreeNode } from './pageTree';
import { comparePageNames } from './pageOrder';

export type PageSectionKind = 'pages' | 'collection' | 'utility';

/** The sections in the order they are listed. */
export const PAGE_SECTIONS: readonly PageSectionKind[] = ['pages', 'collection', 'utility'];

// The pages a server shows by itself rather than one a visitor is linked to: an error page by its status code
// (Astro's `404.astro`, `500.astro`), and the usual names of a password, offline or maintenance page.
const UTILITY_PAGE = /^(?:[45]\d\d|password|offline|maintenance|unauthori[sz]ed)$/i;
const PARAMETER = /\[[^\]]*\]/;

/** Which section lists the page `name` (its path under `src/pages`). */
export function pageSectionOf(name: string, naming: Pick<PageNaming, 'locales'>): PageSectionKind {
  const parts = pageSegments(name);
  const own = localeFolderOf(name, naming) === undefined ? parts : parts.slice(1);
  if (own.some((part) => PARAMETER.test(part))) {
    return 'collection';
  }
  const base = own.at(-1);
  assert(base !== undefined, 'Page sections: a page has a file name');
  return own.length === 1 && UTILITY_PAGE.test(stripPageExtension(base)) ? 'utility' : 'pages';
}

/** Whether a page is a template a collection renders once per entry: drawn with the CMS icon and purple. */
export function isTemplatePageName(name: string | undefined, naming: Pick<PageNaming, 'locales'>): boolean {
  return name !== undefined && pageSectionOf(name, naming) === 'collection';
}

/**
 * The tree the "Pages" section draws: only its own pages, and the folders that hold one. A folder that holds only
 * templates or utility pages (`apartment/` around `apartment/[slug].astro`) is left out, as its pages are listed in
 * their own sections; a folder with nothing in it at all stays, so a folder just made can be seen and filled.
 */
export function pagesSectionTree(tree: PageTreeNode, naming: Pick<PageNaming, 'locales'>): PageTreeNode {
  return prune(tree, naming, 0);
}

function prune(node: PageTreeNode, naming: Pick<PageNaming, 'locales'>, depth: number): PageTreeNode {
  assert(depth <= LIMITS.treeDepthMax, 'Page sections: folder depth exceeds limit');
  const directories = new Map<string, PageTreeNode>();
  for (const [name, child] of node.directories) {
    const kept = prune(child, naming, depth + 1);
    if (kept.pages.length > 0 || kept.directories.size > 0 || countTreePages(child) === 0) {
      directories.set(name, kept);
    }
  }
  return { directories, pages: node.pages.filter((page) => pageSectionOf(page.name, naming) === 'pages') };
}

/**
 * The pages of a section listed flat (templates, utility pages), in the order shown: by name as a person reads it,
 * so "Apartment Template" and "Legal Template" sort alike whether or not they sit in folders.
 */
export function sectionPages<T extends Pick<ScanPage, 'name'>>(
  pages: readonly T[],
  section: Exclude<PageSectionKind, 'pages'>,
  translate: Translator,
  naming: PageNaming,
): readonly T[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return pages
    .filter((page) => pageSectionOf(page.name, naming) === section)
    .map((page) => ({ page, label: pageDisplayLabel(page, translate, naming) }))
    .sort((left, right) => collator.compare(left.label, right.label) || comparePageNames(left.page.name, right.page.name))
    .map((entry) => entry.page);
}

/** The catalog key of a section's title, shared by the Pages panel and the title bar's page menu. */
export function sectionTitleKey(section: PageSectionKind): 'pages.section.pages' | 'pages.section.collection' | 'pages.section.utility' {
  switch (section) {
    case 'pages':
      return 'pages.section.pages';
    case 'collection':
      return 'pages.section.collection';
    case 'utility':
      return 'pages.section.utility';
  }
}
