import { PageRenameButton } from './PageRenameButton';
import { PageSettingsButton } from './PageSettingsButton';
import { PageNameLine } from './rendering/ServerPageMark';
import { TreeDragRow } from '../../ui/TreeDragDrop';
import { PageOrderGap } from './PageOrderGap';
import type { PageOrder } from '../../../shared/properties/pageOrder';
import { orderedPageTree } from './pageTreeOrder';
import { type PageOrderDrag } from './usePageOrderDrag';
import React, { useEffect } from 'react';
import { useScrolledSlice } from '../../ui/growingSlice';
import type { ScanPage } from '../../../shared/properties/projectScan';
import type { HiddenFolders, PageTreeNode, PageTreePage } from './pageTree';
import { isTemplatePageName } from './pageSections';
import { countTreePages, pageTreeNodeAt } from './pageTree';
import { pageDisplayLabel, pageDisplayPath, pageDisplayRoute, pageFolderLabel, type PageNaming } from '../../lib/pageName';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { CmsIcon, FileIcon, FolderIcon, FolderOpenIcon, HomeIcon } from '../../ui/Icons';
import { allowDragEffect } from '../../editor/dragState';
import { can } from '../../../shared/properties/projectRoles';
import { useCurrentRole } from '../../lib/useCurrentRole';
import { PageSelectBox } from './PageSelectionBar';
import type { Selection, SelectionIndex, SelectionRefusal } from './pageSelection';
import type { Translator } from '../../../shared/properties/i18n/messageRef';

export type PageEditing = { readonly kind: 'page'; readonly key: string } | { readonly kind: 'folder'; readonly key: string } | { readonly kind: 'none' };

/** Select mode as the rows draw it: what is ticked, and the click that ticks. Absent when the mode is off. */
export interface PageSelectionView {
  readonly selected: Selection;
  readonly partial: ReadonlySet<string>;
  readonly index: SelectionIndex;
  readonly click: (key: string, extend: boolean) => void;
}

export interface PageTreeActions {
  readonly select: (page: ScanPage) => void;
  readonly movePage: (page: ScanPage, to: string) => void;
  readonly renameFolder: (from: string, to: string) => void;
  readonly setEditing: React.Dispatch<React.SetStateAction<PageEditing>>;
  readonly toggleFolder: (rel: string) => void;
  readonly dragOver: (event: React.DragEvent<HTMLDivElement>, rel: string) => void;
  readonly drop: (event: React.DragEvent<HTMLDivElement>, rel: string) => void;
}

export interface PageTreeViewProps {
  readonly order: PageOrder;
  /** What pages and folders are called: the names given and the site's language folders. */
  readonly naming: PageNaming;
  /** The top-level folders that are not drawn; their pages and folders are rows of the top level. */
  readonly hidden: HiddenFolders;
  /** The project's homepage, by page name (homePagesOf): its row carries the house. */
  readonly homes: ReadonlySet<string>;
  readonly reorder: PageOrderDrag;
  readonly node: PageTreeNode;
  /** The whole page tree, sections included: a reorder keeps the entries of what this tree does not show. */
  readonly fullTree?: PageTreeNode | undefined;
  readonly rel: string;
  readonly depth: number;
  readonly currentPage: ScanPage | undefined;
  readonly collapsed: ReadonlySet<string>;
  readonly editing: PageEditing;
  readonly dropDirectory: string | undefined;
  readonly actions: PageTreeActions;
  readonly selection: PageSelectionView | undefined;
}

/** Rows of one folder drawn at a time; the rest come as the panel is scrolled. */
export const PAGE_ROWS_BATCH = 200;

export function PageTreeView(props: PageTreeViewProps) {
  const entries = orderedPageTree(props.node, props.rel, props.order, props.hidden);
  // Every sibling, drawn or not: a drop reorders the whole folder.
  const siblings = entries.map((entry) => entry.key);
  // Every key of the level, shown here or in another section, so a reorder keeps the others' entries.
  const full = props.fullTree === undefined ? undefined : pageTreeNodeAt(props.fullTree, props.rel);
  const level = full === undefined ? siblings : orderedPageTree(full, props.rel, props.order, props.hidden).map((entry) => entry.key);
  const { shown, more, sentinelRef, reveal } = useScrolledSlice(props.rel, entries.length, PAGE_ROWS_BATCH);
  const current = props.currentPage?.path;
  const currentIndex = entries.findIndex((entry) => entry.kind === 'page' && entry.page.path === current);
  useEffect(() => {
    if (currentIndex >= 0) {
      reveal(currentIndex + 1);
    }
  }, [currentIndex, reveal]);
  return (
    <>
      {entries.slice(0, shown).map((entry, index) => (
        <React.Fragment key={entry.key}>
          <PageOrderGap reorder={props.reorder} parent={props.rel} depth={props.depth} siblings={siblings} level={level} index={index} />
          {entry.kind === 'page' ? <PageRow page={entry.page} props={props} /> : <FolderRows node={entry.node} rel={entry.key.slice(0, -1)} props={props} />}
        </React.Fragment>
      ))}
      {more ? (
        <div ref={sentinelRef} aria-hidden="true" />
      ) : (
        <PageOrderGap reorder={props.reorder} parent={props.rel} depth={props.depth} siblings={siblings} level={level} index={entries.length} />
      )}
    </>
  );
}

/**
 * One page's row: its icon (house, CMS template or page), its name, and its settings gear. The address is no line of
 * its own, as in Webflow: it is the row's tooltip, and Page settings shows and edits it.
 */
export function PageRow({ page, props }: { readonly page: PageTreePage; readonly props: PageTreeViewProps }) {
  const editing = props.editing.kind === 'page' && props.editing.key === page.path;
  const collection = isTemplatePageName(page.name, props.naming);
  const translate = useTranslate();
  const selection = props.selection;
  const refusal = selection?.index.refused.get(page.name);
  return (
    <TreeDragRow
      className={`list-item ${collection ? 'collection' : ''} ${selection === undefined && props.currentPage?.path === page.path ? 'active' : ''} ${selectionClasses(selection, page.name)}`}
      style={{ paddingInlineStart: 8 + props.depth * 14 }}
      data-order-key={page.name}
      data-tooltip={refusal === undefined ? pageDisplayRoute(page, props.naming) : selectionRefusalText(refusal, translate)}
      draggable={!editing && props.reorder.enabled && selection === undefined}
      onDragStart={(event) => {
        startPageDrag(event, page);
        props.reorder.start(event, page.name);
      }}
      onDragEnd={props.reorder.finish}
      onClick={(event) => {
        if (selection !== undefined) {
          selection.click(page.name, event.shiftKey);
        } else if (!editing) {
          props.actions.select(page);
        }
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (selection === undefined) {
          props.actions.setEditing({ kind: 'page', key: page.path });
        }
      }}
    >
      {selection !== undefined && (
        <PageSelectBox
          checked={selection.selected.has(page.name)}
          partial={false}
          refusal={refusal}
          label={translate('pages.select.row', { name: pageDisplayLabel(page, translate, props.naming) })}
        />
      )}
      <span className="icon">{pageRowIcon({ home: props.homes.has(page.name), collection })}</span>
      <span className="page-list-copy">
        <PageNameLine page={page}>{pageDisplayLabel(page, translate, props.naming)}</PageNameLine>
      </span>
      {selection === undefined && <PageSettingsButton open={() => props.actions.setEditing({ kind: 'page', key: page.path })} />}
    </TreeDragRow>
  );
}

function FolderRows({ node, rel, props }: { readonly node: PageTreeNode; readonly rel: string; readonly props: PageTreeViewProps }) {
  const collapsed = props.collapsed.has(rel);
  const editing = props.editing.kind === 'folder' && props.editing.key === rel;
  const count = countTreePages(node);
  return (
    <React.Fragment>
      <FolderRow rel={rel} count={count} collapsed={collapsed} editing={editing} props={props} />
      {!collapsed && <PageTreeView {...props} node={node} rel={rel} depth={props.depth + 1} />}
    </React.Fragment>
  );
}

function FolderRow({
  rel,
  count,
  collapsed,
  editing,
  props,
}: {
  readonly rel: string;
  readonly count: number;
  readonly collapsed: boolean;
  readonly editing: boolean;
  readonly props: PageTreeViewProps;
}) {
  const translate = useTranslate();
  const role = useCurrentRole();
  const renamable = can(role, 'page:rename');
  const selection = props.selection;
  const key = rel + '/';
  const name = pageFolderLabel(rel, props.naming);
  const refusal = selection?.index.refused.get(key);
  return (
    <TreeDragRow
      className={`list-item folder ${selectionClasses(selection, key)}`}
      style={{ paddingInlineStart: 8 + props.depth * 14 }}
      data-tooltip={refusal === undefined ? `/${pageDisplayPath(rel, props.naming)}` : selectionRefusalText(refusal, translate)}
      onClick={(event) => {
        if (selection !== undefined) {
          selection.click(key, event.shiftKey);
        } else if (!editing) {
          props.actions.toggleFolder(rel);
        }
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (renamable && selection === undefined) {
          props.actions.setEditing({ kind: 'folder', key: rel });
        }
      }}
      draggable={!editing && props.reorder.enabled && selection === undefined}
      onDragStart={(event) => props.reorder.start(event, rel + '/')}
      onDragEnd={props.reorder.finish}
      data-order-key={rel + '/'}
      dropBehavior={folderDropBehavior(props, rel)}
    >
      {selection !== undefined && (
        <PageSelectBox
          checked={selection.selected.has(key)}
          partial={selection.partial.has(key)}
          refusal={refusal}
          label={translate('pages.select.folderRow', { name })}
        />
      )}
      <FolderGlyph collapsed={collapsed} toggle={selection === undefined ? undefined : () => props.actions.toggleFolder(rel)} />
      <span className="page-list-copy">
        <span className="label">{name}</span>
      </span>
      {collapsed && count > 0 && <span className="sub folder-count">{translate('pages.folder.count', { count })}</span>}
      {renamable && selection === undefined && <PageRenameButton kind="folder" rename={() => props.actions.setEditing({ kind: 'folder', key: rel })} />}
    </TreeDragRow>
  );
}

// In Select mode a click on the row ticks the folder, so showing or hiding its pages moves to its own icon.
function FolderGlyph({ collapsed, toggle }: { readonly collapsed: boolean; readonly toggle: (() => void) | undefined }) {
  const translate = useTranslate();
  const glyph = collapsed ? <FolderIcon size={13} /> : <FolderOpenIcon size={13} />;
  if (toggle === undefined) {
    return <span className="icon">{glyph}</span>;
  }
  return (
    <span
      className="icon page-select-folder-toggle"
      role="button"
      data-tooltip={translate('pages.select.folderToggle')}
      aria-label={translate('pages.select.folderToggle')}
      aria-expanded={!collapsed}
      onClick={(event) => {
        event.stopPropagation();
        toggle();
      }}
    >
      {glyph}
    </span>
  );
}

/** Why a row cannot be ticked, in the words its tooltip shows. */
export function selectionRefusalText(refusal: SelectionRefusal, translate: Translator): string {
  switch (refusal) {
    case 'homepage':
      return translate('pages.settings.delete.homeRefused');
    case 'otherSections':
      return translate('pages.select.folderRefused');
  }
}

function selectionClasses(selection: PageSelectionView | undefined, key: string): string {
  if (selection === undefined) {
    return '';
  }
  const refused = selection.index.refused.has(key) ? 'page-refused' : '';
  return `page-selecting ${selection.selected.has(key) ? 'page-selected' : ''} ${refused}`;
}

// The homepage's row carries the house, the icon Page settings shows on its Homepage badge. It comes first: the
// homepage of a site that builds every language from one file (`[...lang]/index.astro`) has a pattern for a route too.
function pageRowIcon({ home, collection }: { readonly home: boolean; readonly collection: boolean }) {
  if (home) {
    return <HomeIcon size={13} />;
  }
  return collection ? <CmsIcon size={13} /> : <FileIcon size={13} />;
}

function startPageDrag(event: React.DragEvent<HTMLDivElement>, page: PageTreePage): void {
  event.dataTransfer.setData('avb/page', JSON.stringify({ path: page.path, name: page.name }));
  allowDragEffect(event.dataTransfer, 'move');
}

function folderDropBehavior(props: PageTreeViewProps, rel: string) {
  return {
    active: props.dropDirectory === rel && props.reorder.target === undefined,
    accepts: (event: React.DragEvent<HTMLDivElement>) => event.dataTransfer.types.includes('avb/page'),
    enter: (event: React.DragEvent<HTMLDivElement>) => {
      props.reorder.clearTarget();
      props.actions.dragOver(event, rel);
    },
    drop: (event: React.DragEvent<HTMLDivElement>) => {
      props.reorder.finish();
      props.actions.drop(event, rel);
    },
  };
}
