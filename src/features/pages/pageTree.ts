import type { ScanPage } from '../../../shared/properties/projectScan';
import { assert } from '../../../shared/core/assert';
import { BOUNDARY_LIMITS, pathText, record } from '../../../shared/core/boundary';
import { localeFolderOf, pageSegments, type PageNaming } from '../../lib/pageName';
import { pageOrderParent } from '../../../shared/properties/pageOrder';
import { isLocaleParameter } from '../../../shared/properties/localeParameter';

export interface PageTreePage extends ScanPage {
  readonly base: string;
}

export interface PageTreeNode {
  readonly directories: ReadonlyMap<string, PageTreeNode>;
  readonly pages: readonly PageTreePage[];
}

interface MutablePageTreeNode {
  readonly directories: Map<string, MutablePageTreeNode>;
  readonly pages: PageTreePage[];
}

export interface PageDragPayload {
  readonly path: string;
  readonly name: string;
}

export function buildPageTree(pages: readonly ScanPage[], folders: readonly string[]): PageTreeNode {
  const root = createNode();
  for (const folder of folders) {
    directoryNode(root, folder);
  }
  for (const page of pages) {
    const parts = pageSegments(page.name);
    const base = parts.at(-1);
    assert(base !== undefined, 'Page tree: page has a basename');
    const directory = directoryNode(root, parts.slice(0, -1).join('/'));
    directory.pages.push({ ...page, base });
  }
  return root;
}

/**
 * The top-level folders the panel does not draw: those that only stand for the site's language (`[...lang]`, `en`;
 * localeFolderOf in src/lib/pageName.ts). Their pages and folders are listed at the top level, among the pages
 * around them. Only the drawing changes: every key, drag and move still uses the real path.
 */
export type HiddenFolders = ReadonlySet<string>;

export const NO_HIDDEN_FOLDERS: HiddenFolders = new Set();

export function hiddenPageFolders(tree: PageTreeNode, naming: Pick<PageNaming, 'locales'>): HiddenFolders {
  const hidden = new Set<string>();
  for (const name of tree.directories.keys()) {
    if (localeFolderOf(name, naming) === name) {
      hidden.add(name);
    }
  }
  return hidden;
}

/**
 * The folder new pages and folders go into when none is named: the language parameter folder of a site that builds
 * every language from one page file (`[...lang]`), so what is made exists in every language, as the pages around
 * it do. `''` (the pages folder itself) for every other site, and for one with two such folders, where nothing says
 * which is meant. A folder named after one language (`en`) is never the default: a page made there is in that
 * language alone.
 */
export function newPageFolder(hidden: HiddenFolders): string {
  const parameters = [...hidden].filter(isLocaleParameter);
  const only = parameters[0];
  return parameters.length === 1 && only !== undefined ? only : '';
}

/** The path a new page or folder is made at: under `folder` unless the name already says so. */
export function newPagePath(name: string, folder: string): string {
  const clean = name.trim().replace(/^\/+/, '');
  if (folder === '' || clean === folder || clean.startsWith(`${folder}/`)) {
    return clean;
  }
  return `${folder}/${clean}`;
}

/** The folder whose level of the panel shows the page or folder at `key` (`''`: the top level), as the panel draws it. */
export function pageLevelOf(key: string, hidden: HiddenFolders): string {
  const parent = pageOrderParent(key).replace(/\/$/, '');
  return hidden.has(parent) ? '' : parent;
}

/**
 * Where a page dropped on a level of the panel goes. A folder row takes it into that folder. The top level is the
 * pages folder itself, except for a page that lives under a folder the panel does not draw: its top level is that
 * folder, so dropping it there moves it up inside the folder and never out of it. Moved out, a page built once for
 * every language (`[...lang]/about.astro`) would lose all but one of its addresses.
 */
export function pageDropDirectory(page: string, level: string, hidden: HiddenFolders): string {
  if (level !== '') {
    return level;
  }
  const first = pageSegments(page)[0];
  assert(first !== undefined, 'Page tree: a page path has a first segment');
  return hidden.has(first) && page.includes('/') ? first : '';
}

/** The folder at `rel` (`''`: the root) in `tree`, or undefined when the tree has no such folder. */
export function pageTreeNodeAt(tree: PageTreeNode, rel: string): PageTreeNode | undefined {
  let node: PageTreeNode | undefined = tree;
  for (const part of rel === '' ? [] : pageSegments(rel)) {
    node = node?.directories.get(part);
  }
  return node;
}

export function countTreePages(node: PageTreeNode): number {
  const pending: PageTreeNode[] = [node];
  // A tree reaches each directory once. A node seen twice is a cycle, which would otherwise
  // run to the item limit (now the platform's array maximum, billions of visits) before failing.
  const seen = new Set<PageTreeNode>();
  let count = 0;
  while (pending.length > 0) {
    assert(seen.size < BOUNDARY_LIMITS.itemsMax, 'Page tree: directory count exceeds limit');
    const current = pending.pop();
    assert(current !== undefined, 'Page tree: pending directory exists');
    assert(!seen.has(current), 'Page tree: a directory appears twice (cycle)');
    seen.add(current);
    count += current.pages.length;
    assert(Number.isSafeInteger(count), 'Page tree: page count is a safe integer');
    pending.push(...current.directories.values());
  }
  return count;
}

export function collectPageTreeDirectories(node: PageTreeNode): ReadonlySet<string> {
  const directories = new Set<string>();
  const pending: Array<readonly [string, PageTreeNode]> = [['', node]];
  while (pending.length > 0) {
    assert(directories.size <= BOUNDARY_LIMITS.itemsMax, 'Page tree: directory count exceeds limit');
    const current = pending.pop();
    assert(current !== undefined, 'Page tree: pending directory exists');
    const [parent, currentNode] = current;
    for (const [name, child] of currentNode.directories) {
      const rel = parent ? `${parent}/${name}` : name;
      directories.add(rel);
      pending.push([rel, child]);
    }
  }
  return directories;
}

export function parsePageDragText(input: string): PageDragPayload | undefined {
  try {
    const parsed: unknown = JSON.parse(input);
    const value = record(parsed);
    const name = pathText(value['name']);
    pageSegments(name);
    return { path: pathText(value['path']), name };
  } catch {
    return undefined;
  }
}

export function pageExtension(base: string): string {
  return base.match(/\.(astro|mdx?)$/i)?.[0] ?? '.astro';
}

export function pageDirectory(rel: string): string {
  return rel.split('/').slice(0, -1).join('/');
}

function createNode(): MutablePageTreeNode {
  return { directories: new Map(), pages: [] };
}

function directoryNode(root: MutablePageTreeNode, rel: string): MutablePageTreeNode {
  let node = root;
  if (!rel) {
    return node;
  }
  for (const part of pageSegments(rel)) {
    const existing = node.directories.get(part);
    if (existing) {
      node = existing;
    } else {
      const created = createNode();
      node.directories.set(part, created);
      node = created;
    }
  }
  return node;
}
