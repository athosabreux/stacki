import type { PageOrder } from '../../../shared/properties/pageOrder';
import { NO_HIDDEN_FOLDERS, type HiddenFolders, type PageTreeNode, type PageTreePage } from './pageTree';
import { comparePageNames, leadsFolders } from './pageOrder';

export type PageTreeEntry =
  | { readonly kind: 'page'; readonly key: string; readonly page: PageTreePage }
  | {
      readonly kind: 'folder';
      readonly key: string;
      readonly name: string;
      readonly node: PageTreeNode;
    };

/**
 * The rows of one level of the panel, in the order shown. At the top level, a folder the panel does not draw gives
 * its pages and folders to the level instead of a row of its own; each keeps its real key, so the order file, a drag
 * and a move read the same paths whether or not the folder is drawn.
 */
export function orderedPageTree(tree: PageTreeNode, relative: string, order: PageOrder, hidden: HiddenFolders = NO_HIDDEN_FOLDERS): readonly PageTreeEntry[] {
  const levels: Array<{ readonly node: PageTreeNode; readonly relative: string }> = [{ node: tree, relative }];
  const shownFolders: PageTreeEntry[] = [];
  const dissolved = relative === '' ? hidden : NO_HIDDEN_FOLDERS;
  for (const [name, node] of tree.directories) {
    if (dissolved.has(name)) {
      levels.push({ node, relative: name });
    } else {
      shownFolders.push({ kind: 'folder', key: `${relative ? relative + '/' : ''}${name}/`, name, node });
    }
  }
  // The folders of a folder that is not drawn are drawn; only the top level dissolves.
  for (const level of levels.slice(1)) {
    for (const [name, node] of level.node.directories) {
      shownFolders.push({ kind: 'folder', key: `${level.relative}/${name}/`, name, node });
    }
  }
  const pages = levels
    .flatMap((level) => level.node.pages)
    .sort((left, right) => comparePageNames(left.base, right.base) || left.name.localeCompare(right.name));
  const pageEntry = (page: PageTreePage): PageTreeEntry => ({ kind: 'page', key: page.name, page });
  const folders = shownFolders.sort((left, right) => folderName(left).localeCompare(folderName(right)) || left.key.localeCompare(right.key));
  const defaults: readonly PageTreeEntry[] = [
    ...pages.filter((page) => leadsFolders(page.base)).map(pageEntry),
    ...folders,
    ...pages.filter((page) => !leadsFolders(page.base)).map(pageEntry),
  ];
  const rank = new Map(order.entries.map((key, index) => [key, index]));
  // Stable sorting retains the default order for newly discovered files and folders.
  return [...defaults].sort((left, right) => (rank.get(left.key) ?? order.entries.length) - (rank.get(right.key) ?? order.entries.length));
}

function folderName(entry: PageTreeEntry): string {
  return entry.kind === 'folder' ? entry.name : '';
}
