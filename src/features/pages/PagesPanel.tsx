import { PageTreeRenameDialog } from './PageTreeRenameDialog';
import { useScrolledSlice } from '../../ui/growingSlice';
import { can } from '../../../shared/properties/projectRoles';
import type { PageRename } from '../../../shared/properties/pageRename';
import { useTreeDragCleanup } from '../../ui/TreeDragDrop';
import { useProjectPageOrder } from './pageOrderPersistence';
import { usePageOrderDrag } from './usePageOrderDrag';
import { PageOrderNotice } from './PageOrderNotice';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { WireInjectedRoute } from '../../../shared/ipc/ipcResults';
import type { ScanPage, ScanResult } from '../../../shared/properties/projectScan';
import {
  buildPageTree,
  collectPageTreeDirectories,
  hiddenPageFolders,
  newPageFolder,
  pageDirectory,
  pageDropDirectory,
  pageLevelOf,
  parsePageDragText,
  type HiddenFolders,
  type PageTreeNode,
} from './pageTree';
import { pageDefaultLabel, pageDisplayLabel, pageDisplayRoute, pageFolderLabel, type PageNaming } from '../../lib/pageName';
import { usePageNaming } from '../../lib/pageNamingStore';
import { pageNameOf, withPageName } from '../../../shared/properties/pageOrder';
import { homePagesOf } from '../../../shared/properties/pageSettings';
import type { PageNameHost } from './PageNameField';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { ENGLISH_TRANSLATE } from '../../../shared/properties/i18n/englishTranslator';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { comparePageNames } from './pageOrder';
import { ChevronDownIcon, CmsIcon, FileIcon, FolderPlusIcon, PlusIcon } from '../../ui/Icons';
import { isTemplatePageName, pagesSectionTree, sectionPages, sectionTitleKey, type PageSectionKind } from './pageSections';
import { takePageSettingsRequest, usePageSettingsRequests } from '../../lib/pageSettingsRequest';
import { pageSelectionRows } from './pageSelection';
import type { PageTreeViewProps } from './PageTreeView';
import MoreMenu from '../../ui/MoreMenu';
import type { ConnectionKeyCopy, PageTemplateDraft } from '../../../shared/properties/pageTemplate';
import { NewPageModal } from './PageDialogs';
import { PageTemplateDialog, type ConnectSanity } from './PageTemplateDialog';
import { EmDashTemplateDialog } from './EmDashTemplateDialog';
import { EMDASH_HOST, readEmDashProject } from '../../ipc/emdashBridge';
import { PageSearchPath } from './PageSearchPath';
import { InjectedRoutes } from './InjectedRoutes';
import { PageNameLine } from './rendering/ServerPageMark';
import { PageRow, PageTreeView, selectionRefusalText, type PageEditing, type PageSelectionView, type PageTreeActions, PAGE_ROWS_BATCH } from './PageTreeView';
import { PageSelectBox, PageSelectionBar } from './PageSelectionBar';
import { usePageBulkRemoveFlow, type PageBulkRemoveHost } from './PageBulkRemoveFlow';
import { usePageSelection, type PageSelectionModel } from './usePageSelection';
import { selectionCount, selectionTargets } from './pageSelection';
import './pageSelect.css';
import { PanelHeader } from '../../ui/PanelHeader';
import { componentRuleFile, offeredComponents } from '../../../shared/properties/componentAccess';
import { useCurrentRole } from '../../lib/useCurrentRole';

// A folded "Pages" section draws no rows, so Select all and a Shift range find none there.
const NO_PAGES: PageTreeNode = { directories: new Map(), pages: [] };

interface PagesPanelProps {
  readonly projectPath?: string;
  readonly scan: Pick<ScanResult, 'pages' | 'pageFolders' | 'layouts'>;
  readonly currentPage: ScanPage | undefined;
  readonly injectedRoutes?: readonly WireInjectedRoute[];
  readonly onSelectRoute?: (route: WireInjectedRoute) => void;
  readonly onSelect: (page: ScanPage) => void;
  readonly onCreate: (name: string, layout: string | undefined) => void;
  /** Creates a page template, answering what went wrong, if anything. */
  readonly onCreateTemplate: (draft: PageTemplateDraft, keyCopy: ConnectionKeyCopy | undefined) => Promise<string | undefined>;
  readonly connectSanity: ConnectSanity;
  readonly onMovePage: (page: ScanPage, to: string) => void;
  /** Makes a folder with a placeholder name under `parent` (`''`: the pages folder) and answers its path. */
  readonly onCreateFolder: (parent: string) => Promise<string | undefined>;
  readonly onRename: (change: PageRename) => Promise<void>;
  readonly onRenameFolder: (from: string, to: string) => void;
  /** Deletes the ticked pages and folders as one undoable step (Select mode); without it the panel has no Select button. */
  readonly bulkRemove?: PageBulkRemoveHost;
  /**
   * Draws the Page settings dialog for a page (the gear on its row); without it the row opens the rename dialog.
   * `name` is the page's Name field, saved by this panel to `.stacki/pages.json`.
   */
  readonly renderPageSettings?: (page: ScanPage, close: () => void, name: PageNameHost) => React.ReactNode;
}

export default function PagesPanel(props: PagesPanelProps) {
  const translate = useTranslate();
  const ordering = useProjectPageOrder(props.projectPath);
  const naming = usePageNaming();
  const model = usePagesPanel(props, naming);
  const { hidden, homes } = model;
  const reorder = usePageOrderDrag({
    order: ordering.state.order,
    enabled: ordering.state.kind === 'ready',
    save: (order) => void ordering.save(order),
    levelOf: (key) => pageLevelOf(key, hidden),
  });
  const nameHost = usePageNameHost(ordering, naming);
  // A layout dropdown is read and picked by hand, so it lists what the role may add that way (componentAccess.ts, `componentOffer`).
  const role = useCurrentRole();
  const layouts = useMemo(() => offeredComponents(role, 'browse', props.scan.layouts, componentRuleFile), [role, props.scan.layouts]);
  const {
    showNew,
    setShowNew,
    showTemplate,
    setShowTemplate,
    showEmDash,
    setShowEmDash,
    emdashPresent,
    query,
    setQuery,
    tree,
    searchResults,
    collapsed,
    editing,
    dropDirectory,
    setDropDirectory,
    actions,
    openFolder,
  } = model;
  const { shownTree, sections, closedSections, toggleSection } = model;
  // What can be ticked is what is drawn: a folded section has no rows, except in search results, which list every section.
  const searching = searchResults !== undefined;
  const sectionRows = useMemo(
    () => pageSelectionRows(sections.filter((section) => searching || !closedSections.has(section.kind)).flatMap((section) => section.pages)),
    [closedSections, sections, searching],
  );
  const selection = usePageSelection({
    tree,
    shownTree: !searching && closedSections.has('pages') ? NO_PAGES : shownTree,
    sectionRows,
    hidden,
    order: ordering.state.order,
    collapsed,
    searchResults,
  });
  const removal = usePageBulkRemoveFlow(props.bulkRemove, selection.stop);
  const selectionView = useSelectionView(selection);
  const keys = usePageSelectionKeys(selection);

  return (
    <div className={`panel-section grow ${selection.active ? 'pages-select-mode' : ''}`} tabIndex={selection.active ? -1 : undefined} onKeyDown={keys}>
      <PagesHeader
        createFolder={() => void openFolder()}
        createPage={() => setShowNew(true)}
        createTemplate={() => setShowTemplate(true)}
        createEmDashTemplate={emdashPresent ? () => setShowEmDash(true) : undefined}
        selecting={selection.active}
        toggleSelecting={props.bulkRemove === undefined ? undefined : selection.active ? selection.stop : selection.start}
      />
      <div style={{ padding: '0 12px 8px' }}>
        <input
          value={query}
          maxLength={512}
          placeholder={translate('pages.panel.search')}
          spellCheck={false}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </div>
      <PageEditingDialog editing={editing} props={props} save={model.rename} nameHost={nameHost} close={() => actions.setEditing({ kind: 'none' })} />
      <PageOrderNotice state={ordering.state} reload={ordering.reload} />
      <PageBody
        order={ordering.state.order}
        naming={naming}
        hidden={hidden}
        homes={homes}
        reorder={reorder}
        {...props}
        tree={shownTree}
        fullTree={tree}
        sections={sections}
        closedSections={closedSections}
        toggleSection={toggleSection}
        query={query}
        searchResults={searchResults}
        collapsed={collapsed}
        editing={editing}
        dropDirectory={dropDirectory}
        actions={actions}
        selection={selectionView}
        clearDrop={() => setDropDirectory(undefined)}
      />
      {selection.active && (
        <PageSelectionBar
          count={selectionCount(selection.selected)}
          allShown={selection.allShown}
          someShown={selection.selected.size > 0}
          busy={removal.busy}
          toggleAll={selection.toggleAll}
          remove={() => void removal.run(selectionTargets(selection.selected))}
          cancel={selection.stop}
        />
      )}
      {showNew && (
        <NewPageModal
          layouts={layouts}
          languageFolder={newPageFolder(hidden)}
          onClose={() => setShowNew(false)}
          onCreate={(name, layout) => {
            setShowNew(false);
            props.onCreate(name, layout);
          }}
        />
      )}
      {showEmDash && props.projectPath !== undefined && (
        <EmDashTemplateDialog
          projectPath={props.projectPath}
          layouts={layouts}
          onClose={() => setShowEmDash(false)}
          onCreate={(draft) => props.onCreateTemplate(draft, undefined)}
        />
      )}
      {showTemplate && props.projectPath !== undefined && (
        <PageTemplateDialog
          projectPath={props.projectPath}
          layouts={layouts}
          onClose={() => setShowTemplate(false)}
          onCreate={props.onCreateTemplate}
          connectSanity={props.connectSanity}
        />
      )}
    </div>
  );
}

// A page opens its settings where the host draws them; a folder, or a host without settings, opens the rename dialog.
function PageEditingDialog({
  editing,
  props,
  save,
  nameHost,
  close,
}: {
  readonly editing: PageEditing;
  readonly props: PagesPanelProps;
  /** The panel's rename, which keeps a folder just made in view under its new name. */
  readonly save: (change: PageRename) => Promise<void>;
  readonly nameHost: (key: string) => PageNameHost;
  readonly close: () => void;
}) {
  const render = props.renderPageSettings;
  if (editing.kind === 'page' && render !== undefined) {
    const page = props.scan.pages.find((entry) => entry.path === editing.key);
    return page === undefined ? undefined : <React.Fragment key={page.path}>{render(page, close, nameHost(page.name))}</React.Fragment>;
  }
  return <PageTreeRenameDialog editing={editing} scan={props.scan} save={save} nameHost={nameHost} close={close} />;
}

// The Name field of a page or folder, by its key in the order file (`about.astro`, `blog/`): the name given, the one
// used without it, and a save through the panel's one writer of `.stacki/pages.json`, so a name and a reorder never
// overwrite each other. Names cannot change while the file is being read or written.
function usePageNameHost(ordering: ReturnType<typeof useProjectPageOrder>, naming: PageNaming): (key: string) => PageNameHost {
  const translate = useTranslate();
  const { state, save } = ordering;
  return useCallback(
    (key: string): PageNameHost => {
      const unnamed: PageNaming = { names: {}, locales: naming.locales };
      return {
        custom: pageNameOf(state.order, key),
        fallback: key.endsWith('/') ? pageFolderLabel(key.slice(0, -1), unnamed) : pageDefaultLabel(key, translate, naming),
        disabled: state.kind !== 'ready',
        save: (name) => save(withPageName(state.order, key, name)),
      };
    },
    [naming, save, state, translate],
  );
}

function usePagesPanel(props: PagesPanelProps, naming: PageNaming) {
  const translate = useTranslate();
  const [showNew, setShowNew] = useState(false);
  const [showTemplate, setShowTemplate] = useState(false);
  const [showEmDash, setShowEmDash] = useState(false);
  const emdashPresent = useEmDashPresent(props.projectPath);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [editing, setEditing] = useState<PageEditing>({ kind: 'none' });
  const [dropDirectory, setDropDirectory] = useState<string | undefined>(undefined);
  useTreeDragCleanup(() => setDropDirectory(undefined));
  const tree = useMemo(() => buildPageTree(props.scan.pages, props.scan.pageFolders), [props.scan.pageFolders, props.scan.pages]);
  const directories = useMemo(() => collectPageTreeDirectories(tree), [tree]);
  // A folder that only stands for the site's language is not drawn: its pages are rows of the top level.
  const hidden = useMemo(() => hiddenPageFolders(tree, naming), [tree, naming]);
  const homes = useMemo(() => new Set(homePagesOf(props.scan.pages.map((page) => page.name))), [props.scan.pages]);
  const searchResults = useMemo(() => pagesForQuery(props.scan.pages, query, translate, naming), [props.scan.pages, query, translate, naming]);
  // Folders made here this session: drawn while still empty, so a new folder can be named and filled (pagesSectionTree).
  const [made, setMade] = useState<ReadonlySet<string>>(() => new Set());
  // Webflow's sections: the "Pages" tree holds what someone wrote one of; templates and utility pages are listed flat below
  // it, and a folder with no page in it (empty, or endpoints only) is not drawn.
  const shownTree = useMemo(() => pagesSectionTree(tree, naming, made), [tree, naming, made]);
  const sections = useMemo(
    () =>
      (['collection', 'utility'] as const)
        .map((kind) => ({ kind, pages: sectionPages(props.scan.pages, kind, translate, naming) }))
        .filter((section) => section.pages.length > 0),
    [props.scan.pages, translate, naming],
  );
  const [closedSections, setClosedSections] = useState<ReadonlySet<PageSectionKind>>(() => new Set());
  const toggleSection = useCallback((kind: PageSectionKind) => {
    setClosedSections((previous) => {
      const next = new Set(previous);
      if (!next.delete(kind)) {
        next.add(kind);
      }
      return next;
    });
  }, []);
  const { onCreateFolder } = props;
  // The gear in the title bar's page menu asks for a page's settings; they open here, where the dialog lives.
  const settingsRequests = usePageSettingsRequests();
  useEffect(() => {
    const path = takePageSettingsRequest();
    if (path !== undefined && props.scan.pages.some((page) => page.path === path)) {
      setEditing({ kind: 'page', key: path });
    }
  }, [settingsRequests, props.scan.pages]);

  useEffect(() => {
    setCollapsed((previous) => new Set([...previous].filter((rel) => directories.has(rel))));
    setEditing((previous) => validEditing(previous, props.scan.pages, directories));
    setDropDirectory((previous) => (previous !== undefined && directories.has(previous) ? previous : undefined));
  }, [directories, props.scan.pages]);

  const actions = usePageTreeActions(props, hidden, { setCollapsed, setEditing, setDropDirectory, setMade });
  // A new folder goes where new pages go: beside the pages of every language, on a site that has such a folder.
  const openFolder = useCallback(async () => {
    const rel = await onCreateFolder(newPageFolder(hidden));
    if (rel) {
      setMade((previous) => new Set([...previous, rel]));
      setEditing({ kind: 'folder', key: rel });
    }
  }, [hidden, onCreateFolder]);
  const { onRename } = props;
  // A folder just made and renamed before it holds a page stays in view under its new name.
  const rename = useCallback(
    async (change: PageRename): Promise<void> => {
      await onRename(change);
      if (change.kind === 'folder') {
        setMade((previous) => keptFolders(previous, (rel) => movedFolder(rel, change.from, change.to)));
      }
    },
    [onRename],
  );

  return {
    showNew,
    setShowNew,
    showTemplate,
    setShowTemplate,
    showEmDash,
    setShowEmDash,
    emdashPresent,
    query,
    setQuery,
    tree,
    shownTree,
    sections,
    closedSections,
    toggleSection,
    hidden,
    homes,
    searchResults,
    collapsed,
    editing,
    dropDirectory,
    setDropDirectory,
    actions,
    openFolder,
    rename,
  };
}

// The folders made in the panel, each mapped by `where` (its new path, or undefined once it is gone); the same set when
// nothing changed, so the tree is not drawn again for nothing.
function keptFolders(made: ReadonlySet<string>, where: (rel: string) => string | undefined): ReadonlySet<string> {
  const next = new Set<string>();
  for (const rel of made) {
    const moved = where(rel);
    if (moved !== undefined) {
      next.add(moved);
    }
  }
  const same = next.size === made.size && [...next].every((rel) => made.has(rel));
  return same ? made : next;
}

// A folder's path after the folder `from` (it or one around it) was renamed to `to`.
function movedFolder(rel: string, from: string, to: string): string {
  if (rel === from) {
    return to;
  }
  return rel.startsWith(`${from}/`) ? `${to}${rel.slice(from.length)}` : rel;
}

function usePageTreeActions(
  props: PagesPanelProps,
  hidden: HiddenFolders,
  setters: {
    readonly setCollapsed: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
    readonly setEditing: React.Dispatch<React.SetStateAction<PageEditing>>;
    readonly setDropDirectory: React.Dispatch<React.SetStateAction<string | undefined>>;
    /** The folders made in the panel (pagesSectionTree), which follow a folder that is moved. */
    readonly setMade: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  },
): PageTreeActions {
  const { setCollapsed, setEditing, setDropDirectory, setMade } = setters;
  const toggleFolder = useCallback(
    (rel: string) => {
      setCollapsed((previous) => {
        const next = new Set(previous);
        if (next.has(rel)) {
          next.delete(rel);
        } else {
          next.add(rel);
        }
        return next;
      });
    },
    [setCollapsed],
  );
  const dragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>, rel: string) => {
      if (event.dataTransfer.types.includes('avb/page')) {
        event.preventDefault();
        event.stopPropagation();
        setDropDirectory(rel);
      }
    },
    [setDropDirectory],
  );
  const drop = useCallback(
    (event: React.DragEvent<HTMLDivElement>, rel: string) => {
      event.preventDefault();
      event.stopPropagation();
      setDropDirectory(undefined);
      moveDroppedPage(event, { level: rel, hidden }, props.scan.pages, props.onMovePage);
    },
    [hidden, props.onMovePage, props.scan.pages, setDropDirectory],
  );
  return {
    select: props.onSelect,
    movePage: props.onMovePage,
    // A folder moved by dragging keeps its place among those just made, as a renamed one does.
    renameFolder: (from: string, to: string) => {
      setMade((previous) => keptFolders(previous, (rel) => movedFolder(rel, from, to)));
      props.onRenameFolder(from, to);
    },
    setEditing,
    toggleFolder,
    dragOver,
    drop,
  };
}

// A page dropped on a folder row moves into that folder; dropped on the top level it moves to the top of what the
// panel shows it under (pageDropDirectory), which for a page under a folder that is not drawn is that folder.
function moveDroppedPage(
  event: React.DragEvent<HTMLDivElement>,
  target: { readonly level: string; readonly hidden: HiddenFolders },
  pages: readonly ScanPage[],
  movePage: (page: ScanPage, to: string) => void,
): void {
  const payload = parsePageDragText(event.dataTransfer.getData('avb/page'));
  if (!payload) {
    return;
  }
  const directory = pageDropDirectory(payload.name, target.level, target.hidden);
  if (pageDirectory(payload.name) === directory) {
    return;
  }
  const page = pages.find((item) => item.path === payload.path && item.name === payload.name);
  const base = page?.name.split('/').at(-1);
  if (page && base) {
    movePage(page, directory ? `${directory}/${base}` : base);
  }
}

interface PageBodyProps extends PagesPanelProps {
  readonly order: import('../../../shared/properties/pageOrder').PageOrder;
  readonly naming: PageNaming;
  readonly hidden: HiddenFolders;
  readonly homes: ReadonlySet<string>;
  readonly reorder: import('./usePageOrderDrag').PageOrderDrag;
  readonly tree: ReturnType<typeof buildPageTree>;
  /** Every page and folder, sections included. */
  readonly fullTree: ReturnType<typeof buildPageTree>;
  readonly sections: readonly PanelSection[];
  readonly closedSections: ReadonlySet<PageSectionKind>;
  readonly toggleSection: (kind: PageSectionKind) => void;
  readonly query: string;
  readonly searchResults: readonly ScanPage[] | undefined;
  readonly collapsed: ReadonlySet<string>;
  readonly editing: PageEditing;
  readonly dropDirectory: string | undefined;
  readonly actions: PageTreeActions;
  readonly selection: PageSelectionView | undefined;
  readonly clearDrop: () => void;
}

/** A section listed flat below the "Pages" tree: CMS collection pages or utility pages. */
interface PanelSection {
  readonly kind: Exclude<PageSectionKind, 'pages'>;
  readonly pages: readonly ScanPage[];
}

function PageBody(props: PageBodyProps) {
  const translate = useTranslate();
  const treeProps: PageTreeViewProps = {
    order: props.order,
    naming: props.naming,
    hidden: props.hidden,
    homes: props.homes,
    reorder: props.reorder,
    node: props.tree,
    fullTree: props.fullTree,
    rel: '',
    depth: 0,
    currentPage: props.currentPage,
    collapsed: props.collapsed,
    editing: props.editing,
    dropDirectory: props.dropDirectory,
    actions: props.actions,
    selection: props.selection,
  };
  // A flat section's rows are not reordered by dragging: they are listed by name.
  const flatProps: PageTreeViewProps = { ...treeProps, reorder: { ...props.reorder, enabled: false } };
  return (
    <div
      className={`panel-body ${props.dropDirectory === '' && props.reorder.target === undefined ? 'pages-root-drop' : ''}`}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) {
          props.clearDrop();
        }
      }}
      onDragOver={(event) => props.searchResults === undefined && props.actions.dragOver(event, '')}
      onDrop={(event) => props.searchResults === undefined && props.actions.drop(event, '')}
    >
      {props.searchResults ? (
        <SearchResults
          pages={props.searchResults}
          query={props.query}
          naming={props.naming}
          currentPage={props.currentPage}
          select={props.onSelect}
          selection={props.selection}
        />
      ) : (
        <>
          <SectionHead kind="pages" closed={props.closedSections.has('pages')} toggle={props.toggleSection} />
          {!props.closedSections.has('pages') && <PageTreeView {...treeProps} />}
          {props.sections.map((section) => (
            <React.Fragment key={section.kind}>
              <SectionHead kind={section.kind} closed={props.closedSections.has(section.kind)} toggle={props.toggleSection} />
              {!props.closedSections.has(section.kind) &&
                section.pages.map((page) => <PageRow key={page.path} page={{ ...page, base: page.name.split('/').at(-1) ?? page.name }} props={flatProps} />)}
            </React.Fragment>
          ))}
          {props.scan.pages.length === 0 && props.scan.pageFolders.length === 0 && (props.injectedRoutes?.length ?? 0) === 0 && (
            <div className="props-empty">{translate('pages.panel.empty')}</div>
          )}
          <InjectedRoutes routes={props.injectedRoutes ?? []} currentPage={props.currentPage} select={props.onSelectRoute} />
        </>
      )}
    </div>
  );
}

// A section's title row, after Webflow's: a chevron to fold the section and its name. Not a `.list-item`: it is no page.
function SectionHead({ kind, closed, toggle }: { readonly kind: PageSectionKind; readonly closed: boolean; readonly toggle: (kind: PageSectionKind) => void }) {
  const translate = useTranslate();
  return (
    <button className={`pages-section-head ${kind === 'collection' ? 'collection' : ''}`} aria-expanded={!closed} onClick={() => toggle(kind)}>
      <ChevronDownIcon size={10} className={closed ? 'pages-section-chevron closed' : 'pages-section-chevron'} />
      <span>{translate(sectionTitleKey(kind))}</span>
    </button>
  );
}

function SearchResults({
  pages,
  query,
  naming,
  currentPage,
  select,
  selection,
}: {
  readonly pages: readonly ScanPage[];
  readonly query: string;
  readonly naming: PageNaming;
  readonly currentPage: ScanPage | undefined;
  readonly select: (page: ScanPage) => void;
  readonly selection: PageSelectionView | undefined;
}) {
  const translate = useTranslate();
  const { shown, more, sentinelRef } = useScrolledSlice(query, pages.length, PAGE_ROWS_BATCH);
  if (pages.length === 0) {
    return <div className="props-empty">{translate('pages.panel.noMatch', { query: query.trim() })}</div>;
  }
  const rows = pages.slice(0, shown).map((page) => {
    const refusal = selection?.index.refused.get(page.name);
    const ticked = selection?.selected.has(page.name) === true;
    return (
      <div
        key={page.path}
        className={`list-item ${isTemplatePageName(page.name, naming) ? 'collection' : ''} ${selection === undefined && currentPage?.path === page.path ? 'active' : ''} ${selection === undefined ? '' : `page-selecting ${ticked ? 'page-selected' : ''} ${refusal === undefined ? '' : 'page-refused'}`}`}
        data-tooltip={refusal === undefined ? undefined : selectionRefusalText(refusal, translate)}
        onClick={(event) => (selection === undefined ? select(page) : selection.click(page.name, event.shiftKey))}
      >
        {selection !== undefined && (
          <PageSelectBox
            checked={ticked}
            partial={false}
            refusal={refusal}
            label={translate('pages.select.row', { name: pageDisplayLabel(page, translate, naming) })}
          />
        )}
        <span className="icon">{isTemplatePageName(page.name, naming) ? <CmsIcon size={13} /> : <FileIcon size={13} />}</span>
        <span className="page-list-copy">
          <PageNameLine page={page}>{pageDisplayLabel(page, translate, naming)}</PageNameLine>
          <PageSearchPath path={pageDisplayRoute(page, naming)} query={query} />
        </span>
      </div>
    );
  });
  return (
    <>
      {rows}
      {more && <div ref={sentinelRef} aria-hidden="true" />}
    </>
  );
}

// The two things `+` makes. A template gets the CMS icon its rows have in the tree.
export function pageCreateMenuItems(
  actions: { readonly createPage: () => void; readonly createTemplate: () => void; readonly createEmDashTemplate?: (() => void) | undefined },
  translate: Translator = ENGLISH_TRANSLATE,
) {
  const emdash = actions.createEmDashTemplate;
  return [
    { label: translate('pages.create.page'), icon: <FileIcon size={13} />, onSelect: actions.createPage },
    { label: translate('pages.create.template'), icon: <CmsIcon size={13} />, onSelect: actions.createTemplate },
    // Only a project that uses EmDash is offered its template: its types come from EmDash itself.
    ...(emdash === undefined ? [] : [{ label: translate('emdash.template.menu'), icon: <CmsIcon size={13} />, onSelect: emdash }]),
  ];
}

/** Whether the project uses EmDash, read once per project; false where the host cannot read it. */
function useEmDashPresent(projectPath: string | undefined): boolean {
  const [present, setPresent] = useState(false);
  useEffect(() => {
    let current = true;
    if (EMDASH_HOST.available && projectPath !== undefined) {
      readEmDashProject(projectPath).then(
        (project) => current && setPresent(project.kind === 'present'),
        () => current && setPresent(false),
      );
    }
    return () => {
      current = false;
    };
  }, [projectPath]);
  return present;
}

function PagesHeader({
  createFolder,
  createPage,
  createTemplate,
  createEmDashTemplate,
  selecting,
  toggleSelecting,
}: {
  readonly createFolder: () => void;
  readonly createPage: () => void;
  readonly createTemplate: () => void;
  readonly createEmDashTemplate: (() => void) | undefined;
  readonly selecting: boolean;
  /** Turns Select mode on or off; absent where the host cannot delete several pages. */
  readonly toggleSelecting: (() => void) | undefined;
}) {
  // Creating and deleting pages appear only for a role that may (shared/properties/projectRoles.ts).
  const translate = useTranslate();
  const role = useCurrentRole();
  const creatable = can(role, 'page:create');
  const deletable = can(role, 'page:delete') && toggleSelecting !== undefined;
  return (
    <PanelHeader
      title={translate('pages.title')}
      actions={
        (creatable || deletable) && (
          <>
            {deletable && (
              <button
                className="asset-select-link"
                aria-label={translate(selecting ? 'pages.select.stop' : 'pages.select.start')}
                aria-pressed={selecting}
                data-tooltip={translate(selecting ? 'pages.select.stopTitle' : 'pages.select.startTitle')}
                onClick={toggleSelecting}
              >
                {translate(selecting ? 'pages.select.stop' : 'pages.select.start')}
              </button>
            )}
            {creatable && !selecting && (
              <>
                <button className="ghost" data-tooltip={translate('pages.folder.new')} aria-label={translate('pages.folder.new')} onClick={createFolder}>
                  <FolderPlusIcon size={13} />
                </button>
                <MoreMenu
                  className="ghost"
                  title={translate('pages.new.button')}
                  icon={<PlusIcon size={13} />}
                  width={190}
                  items={pageCreateMenuItems({ createPage, createTemplate, createEmDashTemplate }, translate)}
                />
              </>
            )}
          </>
        )
      }
    />
  );
}

// What the rows draw of the mode: nothing at all while it is off, so an ordinary panel does no selection work.
function useSelectionView(selection: PageSelectionModel): PageSelectionView | undefined {
  const { active, selected, partial, index, click } = selection;
  return useMemo(() => (active ? { selected, partial, index, click } : undefined), [active, click, index, partial, selected]);
}

// Esc leaves the mode; Cmd or Ctrl and A ticks every row shown, unless a text field has the keys (the search box keeps its own select all).
function usePageSelectionKeys(selection: PageSelectionModel) {
  const { active, stop, selectAll } = selection;
  return useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      if (!active) {
        return;
      }
      if (event.key === 'Escape') {
        event.stopPropagation();
        stop();
        return;
      }
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && !typing) {
        event.preventDefault();
        selectAll();
      }
    },
    [active, selectAll, stop],
  );
}

function pagesForQuery(pages: readonly ScanPage[], query: string, translate: Translator, naming: PageNaming): readonly ScanPage[] | undefined {
  const clean = query.trim().toLowerCase();
  if (!clean) {
    return undefined;
  }
  return pages
    .filter((page) => [page.name, page.route, pageDisplayLabel(page, translate, naming)].some((value) => value.toLowerCase().includes(clean)))
    .sort((left, right) => comparePageNames(left.name, right.name));
}

function validEditing(editing: PageEditing, pages: readonly ScanPage[], directories: ReadonlySet<string>): PageEditing {
  if (editing.kind === 'page') {
    return pages.some((page) => page.path === editing.key) ? editing : { kind: 'none' };
  }
  if (editing.kind === 'folder') {
    return directories.has(editing.key) ? editing : { kind: 'none' };
  }
  return editing;
}
