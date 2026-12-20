// Shared ordering uses page-relative paths, with a trailing slash identifying folders.
// The same file holds the names a person gave pages and folders, keyed the same way: a name is how the Pages panel
// and every other list call a page, apart from its file, its address and its SEO title (Webflow's page "Name").
import { record } from '../core/boundary';
import { LIMITS, PLATFORM_LIMITS } from '../core/limits';

// Every page of any site can be ordered and named: the bounds are the platform's, not Stacki's (AGENTS.md rule 11).
export const PAGE_ORDER_LIMITS = {
  entriesMax: PLATFORM_LIMITS.arrayLengthMax,
  pathCharsMax: LIMITS.ipcPathCharsMax,
  nameCharsMax: LIMITS.ipcFieldCharsMax,
} as const;
export type PageNames = Readonly<Record<string, string>>;
export interface PageOrder {
  readonly version: 1;
  readonly entries: readonly string[];
  /** Names by page-relative path (`about.astro`, `blog/`); absent when no page or folder has one, so such a file reads as it always did. */
  readonly names?: PageNames;
}
export const EMPTY_PAGE_ORDER: PageOrder = { version: 1, entries: [] };
export type PageDropPosition = 'before' | 'after';

export function pageOrderKey(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length === 0) {
    return undefined;
  }
  if (input.length > PAGE_ORDER_LIMITS.pathCharsMax || /[\\\u0000-\u001f]/.test(input)) {
    return undefined;
  }
  const path = input.endsWith('/') ? input.slice(0, -1) : input;
  if (path.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    return undefined;
  }
  if (!input.endsWith('/') && !/\.(astro|mdx?)$/i.test(input)) {
    return undefined;
  }
  return input;
}

/** A name as it is stored: one trimmed line with something in it. Undefined for anything else. */
export function pageNameText(input: unknown): string | undefined {
  if (typeof input !== 'string') {
    return undefined;
  }
  const name = input.trim();
  if (name.length === 0 || name.length > PAGE_ORDER_LIMITS.nameCharsMax) {
    return undefined;
  }
  return /[\u0000-\u001f\u007f]/.test(name) ? undefined : name;
}

export function parsePageOrder(input: unknown): PageOrder {
  const value = record(input);
  if (value['version'] !== 1) {
    throw new Error('Unsupported page order version');
  }
  const entries = value['entries'];
  if (!Array.isArray(entries) || entries.length > PAGE_ORDER_LIMITS.entriesMax) {
    throw new Error('Invalid page order entries');
  }
  const keys = entries.map((entry: unknown) => {
    const key = pageOrderKey(entry);
    if (key === undefined) {
      throw new Error('Invalid page order path');
    }
    return key;
  });
  if (new Set(keys).size !== keys.length) {
    throw new Error('Duplicate page order path');
  }
  return withNames({ version: 1, entries: keys }, parsePageNames(value['names']));
}

function parsePageNames(input: unknown): PageNames {
  if (input === undefined) {
    return {};
  }
  const names: Record<string, string> = {};
  const listed = Object.entries(record(input));
  if (listed.length > PAGE_ORDER_LIMITS.entriesMax) {
    throw new Error('Invalid page names');
  }
  for (const [path, written] of listed) {
    const key = pageOrderKey(path);
    if (key === undefined) {
      throw new Error('Invalid page name path');
    }
    // A name typed into the file by hand may carry spaces around it; it is read as the name it means, so one stray
    // space never makes the whole order unreadable. What is no name at all (not text, empty, two lines) is refused.
    const name = pageNameText(written);
    if (name === undefined) {
      throw new Error('Invalid page name');
    }
    names[key] = name;
  }
  return names;
}

// One written form: no `names` key at all when nothing is named, and the names sorted by path, so two editors that
// name the same pages write the same bytes.
function withNames(order: Pick<PageOrder, 'version' | 'entries'>, names: PageNames): PageOrder {
  const paths = Object.keys(names).sort();
  if (paths.length === 0) {
    return { version: 1, entries: order.entries };
  }
  const sorted: Record<string, string> = {};
  for (const path of paths) {
    const name = names[path];
    if (name !== undefined) {
      sorted[path] = name;
    }
  }
  return { version: 1, entries: order.entries, names: sorted };
}

/** The name a person gave the page or folder at `key`, if any. */
export function pageNameOf(order: Pick<PageOrder, 'names'>, key: string): string | undefined {
  const names = order.names;
  // Own keys only: a folder called `constructor/` has no name until one is given.
  return names !== undefined && Object.hasOwn(names, key) ? names[key] : undefined;
}

/** The order with the page or folder at `key` named, or with its name taken away (`undefined`: it is called by its default again). */
export function withPageName(order: PageOrder, key: string, name: string | undefined): PageOrder {
  if (pageOrderKey(key) === undefined) {
    throw new Error('Invalid page name path');
  }
  const names: Record<string, string> = { ...order.names };
  delete names[key];
  if (name !== undefined) {
    const text = pageNameText(name);
    if (text === undefined) {
      throw new Error('Invalid page name');
    }
    names[key] = text;
  }
  return withNames(order, names);
}

/**
 * The order without the names of pages and folders that were deleted (`gone` says which keys). A name left behind
 * would be worn by the next page made at that path. Places in the order are left as they are: a stale one ranks
 * nothing and goes when its folder is next reordered.
 */
export function withoutPageNames(order: PageOrder, gone: (key: string) => boolean): PageOrder {
  const names: Record<string, string> = {};
  for (const [key, name] of Object.entries(order.names ?? {})) {
    if (!gone(key)) {
      names[key] = name;
    }
  }
  return withNames(order, names);
}

/**
 * The order after files moved: every key, of the order and of the names, is passed through `moved`, so a name and a
 * place follow their page or folder to its new path. A name left behind for a path that a moved page now takes (a page
 * deleted long ago) gives way to the name that moved there; two places on one path are refused by the parser.
 */
export function movePageOrderKeys(order: PageOrder, moved: (key: string) => string): PageOrder {
  const kept: Record<string, string> = {};
  const arrived: Record<string, string> = {};
  for (const [key, name] of Object.entries(order.names ?? {})) {
    const next = moved(key);
    if (next === key) {
      kept[key] = name;
    } else {
      arrived[next] = name;
    }
  }
  const names = { ...kept, ...arrived };
  return parsePageOrder({ version: 1, entries: order.entries.map(moved), ...(Object.keys(names).length === 0 ? {} : { names }) });
}

export function pageOrderParent(key: string): string {
  const path = key.endsWith('/') ? key.slice(0, -1) : key;
  return path.slice(0, path.lastIndexOf('/') + 1);
}

/**
 * Moves `source` before or after `target` among `siblings`, the rows one level of the Pages panel shows. They are
 * one folder's children, or the children of several folders shown as one level: a folder that only stands for the
 * site's language is not drawn, so its pages sit among the pages around it. The order is one list of paths ranked by
 * position, so the level is written as a run in the order shown.
 *
 * `level` is every key of that level, shown or not (default: `siblings`). A row the level does not show (a CMS
 * template listed in its own section) keeps its entry, after the rows that were moved; only keys gone from the
 * level are dropped.
 */
export function reorderPageEntries(
  order: PageOrder,
  siblings: readonly string[],
  move: { readonly source: string; readonly target: string; readonly position: PageDropPosition },
  level: readonly string[] = siblings,
): PageOrder {
  const { source, target, position } = move;
  if (source === target || !siblings.includes(source) || !siblings.includes(target)) {
    return order;
  }
  const parents = new Set(siblings.map(pageOrderParent));
  const next = siblings.filter((key) => key !== source);
  next.splice(next.indexOf(target) + (position === 'after' ? 1 : 0), 0, source);
  const shown = new Set(siblings);
  const existing = new Set(level);
  const unshown = order.entries.filter((key) => parents.has(pageOrderParent(key)) && existing.has(key) && !shown.has(key));
  // Keep other folders' ordering and the level's rows not shown; remove stale siblings when that folder is reordered.
  return parsePageOrder({
    ...order,
    entries: [...order.entries.filter((key) => !parents.has(pageOrderParent(key))), ...next, ...unshown],
  });
}
