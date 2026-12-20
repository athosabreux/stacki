import Popup from '../../ui/Popup';
import { useGrowingSlice } from '../../ui/growingSlice';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { comparePageNames } from './pageOrder';
import { FileIcon, CmsIcon, ChevronDownIcon, CheckIcon, ChevronLeftIcon, GearIcon, HomeIcon } from '../../ui/Icons';
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { homePagesOf } from '../../../shared/properties/pageSettings';
import { pageDisplayLabel, pageDisplayPath, pageDisplayRoute, type PageNaming } from '../../lib/pageName';
import { usePageNaming } from '../../lib/pageNamingStore';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { isTemplatePageName, PAGE_SECTIONS, pageSectionOf, sectionPages, sectionTitleKey, type PageSectionKind } from './pageSections';
import { templateItems, type TemplateEntry, type TemplateItem } from './templateItems';

// The page menu in the title bar, after Webflow's: the page being edited on top with its settings gear, a search,
// then every page in the sections of the Pages panel (Pages, CMS collection pages, Utility pages). On a CMS template
// the menu opens on the template's items instead ("ODA Deluxe Suite", …), the entry the canvas shows ticked, with a
// way back to the pages.

interface Page {
  readonly name: string;
  readonly path: string;
  readonly route: string;
  readonly title?: string | undefined;
}

/** The entries of the template on the canvas: what the item view lists, and how a pick reaches the canvas. */
export interface PageSwitcherItems {
  readonly pattern: string;
  readonly entries: readonly TemplateEntry[];
  readonly index: number;
  readonly onPick: (index: number) => void;
}

interface PageSwitcherProps<T extends Page> {
  readonly pages?: readonly T[] | undefined;
  readonly currentPage?: T | undefined;
  readonly onSelect: (page: T) => void;
  /** Opens Page settings for the page being edited (the gear in the menu's header); absent where the host has none. */
  readonly onOpenSettings?: ((page: T) => void) | undefined;
  /** The current template's entries; absent for a page that is not a template, or before they are read. */
  readonly items?: PageSwitcherItems | undefined;
}

type MenuView = 'pages' | 'items';

function PageGlyph({ page, size, homes }: { readonly page: Page | undefined; readonly size: number; readonly homes: ReadonlySet<string> }) {
  const naming = usePageNaming();
  if (page !== undefined && homes.has(page.name)) {
    return <HomeIcon size={size} />;
  }
  return isTemplatePageName(page?.name, naming) ? <CmsIcon size={size} /> : <FileIcon size={size} />;
}

// Keep the selected page object intact: callers may carry source metadata beyond this projection.
export default function PageSwitcher<T extends Page>(props: PageSwitcherProps<T>) {
  const translate = useTranslate();
  const naming = usePageNaming();
  const state = usePageSwitcher(props, naming);
  const template = isTemplatePageName(props.currentPage?.name, naming);
  const item = state.currentItem;
  return (
    <>
      <button
        ref={state.buttonRef}
        className={`page-switch-btn ${template ? 'collection' : ''}`}
        data-tooltip={translate('pages.switcher.switch')}
        aria-label={translate('pages.switcher.current')}
        aria-haspopup="listbox"
        aria-expanded={state.open}
        data-file={props.currentPage?.path}
        onClick={() => state.setOpen((open) => !open)}
      >
        <PageGlyph page={props.currentPage} size={12} homes={state.homes} />
        <span className="page-switch-label">
          {props.currentPage ? pageDisplayLabel(props.currentPage, translate, naming) : translate('pages.switcher.none')}
        </span>
        {item !== undefined && <span className="page-switch-item">{item.name}</span>}
        <ChevronDownIcon size={10} className="page-switch-chevron" />
      </button>
      {state.open && state.position && <PageMenu state={state} props={props} />}
    </>
  );
}

function usePageSwitcher<T extends Page>(props: PageSwitcherProps<T>, naming: PageNaming) {
  const { pages, currentPage, onSelect, items } = props;
  assert((pages?.length ?? 0) <= LIMITS.scanEntriesMax, 'PageSwitcher: page limit exceeded');
  const translate = useTranslate();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<MenuView>('pages');
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const position = usePagePosition(buttonRef, { open });
  const homes = new Set(homePagesOf((pages ?? []).map((page) => page.name)));
  const groups = pageSwitcherGroups(pages, query, translate, naming);
  const filtered = groups.flatMap((group) => group.pages);
  const templateOpen = items !== undefined && isTemplatePageName(currentPage?.name, naming);
  const allItems = templateOpen ? templateItems(items.pattern, items.entries, items.index, translate) : [];
  const shownItems = filterItems(allItems, query);
  const currentItem = allItems.find((entry) => entry.index === items?.index);
  // Read when the menu opens, not as effect dependencies: a page list that
  // changes while the menu is open must not clear the search the user typed.
  const opening = useRef({ pages, currentPage, naming, templateOpen, allItems, index: items?.index });
  opening.current = { pages, currentPage, naming, templateOpen, allItems, index: items?.index };
  useEffect(() => {
    if (!open) {
      return;
    }
    const now = opening.current;
    setQuery('');
    // Open on what is being edited, not the first row, so the highlight and the check agree and Enter keeps it.
    if (now.templateOpen && now.allItems.length > 0) {
      setView('items');
      setHighlight(
        Math.max(
          0,
          now.allItems.findIndex((entry) => entry.index === now.index),
        ),
      );
    } else {
      setView('pages');
      const rows = pageSwitcherGroups(now.pages, '', translate, now.naming).flatMap((group) => group.pages);
      setHighlight(pageSwitcherOpeningIndex(rows, now.currentPage));
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [open, translate]);
  const showView = (next: MenuView, row: number): void => {
    setView(next);
    setQuery('');
    setHighlight(row);
    inputRef.current?.focus();
  };
  const pick = (page: T | undefined): void => {
    if (page !== undefined && page.path === currentPage?.path && templateOpen && allItems.length > 0) {
      // The template on the canvas: its items are what there is to choose from.
      showView(
        'items',
        Math.max(
          0,
          allItems.findIndex((entry) => entry.index === items?.index),
        ),
      );
      return;
    }
    setOpen(false);
    if (page && page.path !== currentPage?.path) {
      onSelect(page);
    }
  };
  const pickItem = (entry: TemplateItem | undefined): void => {
    setOpen(false);
    if (entry !== undefined && entry.index !== items?.index) {
      items?.onPick(entry.index);
    }
  };
  const back = (): void => {
    const rows = pageSwitcherGroups(pages, '', translate, naming).flatMap((group) => group.pages);
    showView('pages', pageSwitcherOpeningIndex(rows, currentPage));
  };
  return {
    open,
    setOpen,
    view,
    query,
    setQuery,
    highlight,
    setHighlight,
    buttonRef,
    popupRef,
    inputRef,
    position,
    homes,
    groups,
    filtered,
    shownItems,
    currentItem,
    pick,
    pickItem,
    back,
  };
}

function usePagePosition(buttonRef: RefObject<HTMLButtonElement>, { open }: { readonly open: boolean }) {
  const [position, setPosition] = useState<{ readonly left: number; readonly top: number } | undefined>(undefined);
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) {
      return;
    }
    const rectangle = buttonRef.current.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(window.innerWidth - 288, rectangle.left + rectangle.width / 2 - 140)),
      top: rectangle.bottom + 6,
    });
  }, [open, buttonRef]);
  return position;
}

const PAGE_MENU_BATCH = 200;

type PageState<T extends Page> = ReturnType<typeof usePageSwitcher<T>>;
function PageMenu<T extends Page>({ state, props }: { readonly state: PageState<T>; readonly props: PageSwitcherProps<T> }) {
  const translate = useTranslate();
  const naming = usePageNaming();
  const items = state.view === 'items';
  const count = items ? state.shownItems.length : state.filtered.length;
  const onInputKey = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        state.setHighlight((index) => Math.min(index + 1, count - 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        state.setHighlight((index) => Math.max(index - 1, 0));
        break;
      case 'Enter':
        event.preventDefault();
        if (items) {
          state.pickItem(state.shownItems[Math.min(state.highlight, count - 1)]);
        } else if (count > 0) {
          state.pick(state.filtered[Math.min(state.highlight, count - 1)]);
        }
        break;
    }
  };
  const current = props.currentPage;
  const settings = props.onOpenSettings;
  return (
    <Popup mode="popover" portal={false} onClose={() => state.setOpen(false)} ref={state.popupRef} className="page-menu" style={state.position ?? undefined}>
      {items ? (
        <div className="page-menu-head collection">
          <button className="page-menu-back" data-tooltip={translate('pages.switcher.back')} aria-label={translate('pages.switcher.back')} onClick={state.back}>
            <ChevronLeftIcon size={12} />
          </button>
          <CmsIcon size={12} />
          <span className="page-menu-head-name">{current ? pageDisplayLabel(current, translate, naming) : ''}</span>
        </div>
      ) : (
        current !== undefined && (
          <div className={`page-menu-head ${isTemplatePageName(current.name, naming) ? 'collection' : ''}`}>
            <span className="page-menu-caption">{translate('pages.switcher.current')}</span>
            <span className="page-menu-head-row">
              <PageGlyph page={current} size={12} homes={state.homes} />
              <span className="page-menu-head-name">{pageDisplayLabel(current, translate, naming)}</span>
              {settings !== undefined && (
                <button
                  className="page-menu-gear"
                  data-tooltip={translate('pages.settings.open')}
                  aria-label={translate('pages.settings.open')}
                  onClick={() => {
                    state.setOpen(false);
                    settings(current);
                  }}
                >
                  <GearIcon size={12} />
                </button>
              )}
            </span>
          </div>
        )
      )}
      <input
        ref={state.inputRef}
        className="page-menu-search"
        aria-label={translate(items ? 'shell.dynamicPicker.search' : 'pages.switcher.search')}
        value={state.query}
        placeholder={translate(items ? 'shell.dynamicPicker.search' : 'pages.switcher.searchPlaceholder')}
        spellCheck={false}
        onChange={(event) => {
          state.setQuery(event.target.value);
          state.setHighlight(0);
        }}
        onKeyDown={onInputKey}
      />
      {items ? <ItemList state={state} /> : <PageList state={state} currentPage={current} />}
    </Popup>
  );
}

function PageList<T extends Page>({ state, currentPage }: { readonly state: PageState<T>; readonly currentPage: T | undefined }) {
  const translate = useTranslate();
  // Rows are drawn as they are reached; the search and the arrow keys run over every page.
  const { shown, more, rootRef, sentinelRef, reveal } = useGrowingSlice(state.query, state.filtered.length, PAGE_MENU_BATCH);
  const highlight = state.highlight;
  useLayoutEffect(() => reveal(highlight + 1), [highlight, reveal]);
  let offset = 0;
  return (
    <div ref={rootRef} className="page-menu-list" role="listbox" aria-label={translate('pages.title')}>
      {state.groups.map((group) => {
        const start = offset;
        offset += group.pages.length;
        const rows = group.pages.slice(0, Math.max(0, shown - start));
        if (rows.length === 0) {
          return undefined;
        }
        return (
          <div key={group.section} role="group" aria-label={translate(sectionTitleKey(group.section))}>
            <div className="page-menu-section">{translate(sectionTitleKey(group.section))}</div>
            {rows.map((page, index) => (
              <PageRow
                key={page.path}
                page={page}
                homes={state.homes}
                current={page.path === currentPage?.path}
                highlighted={start + index === state.highlight}
                onHover={() => state.setHighlight(start + index)}
                onPick={() => state.pick(page)}
              />
            ))}
          </div>
        );
      })}
      {more && <div ref={sentinelRef} aria-hidden="true" />}
      {state.filtered.length === 0 && <div className="page-menu-empty">{translate('pages.switcher.empty')}</div>}
    </div>
  );
}

function ItemList<T extends Page>({ state }: { readonly state: PageState<T> }) {
  const translate = useTranslate();
  const { shown, more, rootRef, sentinelRef, reveal } = useGrowingSlice(state.query, state.shownItems.length, PAGE_MENU_BATCH);
  const highlight = state.highlight;
  useLayoutEffect(() => reveal(highlight + 1), [highlight, reveal]);
  return (
    <div ref={rootRef} className="page-menu-list" role="listbox" aria-label={translate('shell.dynamicPicker.title')}>
      {state.shownItems.slice(0, shown).map((entry, index) => (
        <MenuRow
          key={entry.index}
          className="collection"
          tooltip={entry.route}
          current={entry.index === state.currentItem?.index}
          highlighted={index === state.highlight}
          onHover={() => state.setHighlight(index)}
          onPick={() => state.pickItem(entry)}
          glyph={<FileIcon size={12} />}
          name={entry.name}
        />
      ))}
      {more && <div ref={sentinelRef} aria-hidden="true" />}
      {state.shownItems.length === 0 && <div className="page-menu-empty">{translate('pages.switcher.noItems')}</div>}
    </div>
  );
}

function PageRow({
  page,
  homes,
  current,
  highlighted,
  onHover,
  onPick,
}: {
  readonly page: Page;
  readonly homes: ReadonlySet<string>;
  readonly current: boolean;
  readonly highlighted: boolean;
  readonly onHover: () => void;
  readonly onPick: () => void;
}) {
  const translate = useTranslate();
  const naming = usePageNaming();
  return (
    <MenuRow
      file={page.path}
      className={isTemplatePageName(page.name, naming) ? 'collection' : ''}
      tooltip={pageDisplayRoute(page, naming)}
      current={current}
      highlighted={highlighted}
      onHover={onHover}
      onPick={onPick}
      glyph={<PageGlyph page={page} size={12} homes={homes} />}
      name={pageDisplayLabel(page, translate, naming)}
    />
  );
}

function MenuRow(props: {
  readonly file?: string | undefined;
  readonly className: string;
  readonly tooltip: string;
  readonly current: boolean;
  readonly highlighted: boolean;
  readonly onHover: () => void;
  readonly onPick: () => void;
  readonly glyph: React.ReactNode;
  readonly name: string;
}) {
  return (
    <div
      role="option"
      aria-selected={props.current}
      data-file={props.file}
      data-tooltip={props.tooltip}
      className={`page-menu-item ${props.className} ${props.highlighted ? 'highlight' : ''} ${props.current ? 'current' : ''}`}
      onMouseEnter={props.onHover}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button === 0) {
          event.preventDefault();
          props.onPick();
        }
      }}
      onClick={props.onPick}
    >
      {props.glyph}
      <span className="page-menu-name">{props.name}</span>
      {props.current && <CheckIcon size={11} />}
    </div>
  );
}

/** The row the menu opens on: the current page's row, or the first when the current page is not listed. */
export function pageSwitcherOpeningIndex(pages: readonly Page[], currentPage: Page | undefined): number {
  const index = currentPage === undefined ? -1 : pages.findIndex((page) => page.path === currentPage.path);
  const opening = index < 0 ? 0 : index;
  assert(opening >= 0, 'PageSwitcher: opening row is negative');
  assert(pages.length === 0 || opening < pages.length, 'PageSwitcher: opening row is past the list');
  return opening;
}

/** The pages the menu lists for `query`, in its sections; a section with no page is left out. */
export function pageSwitcherGroups<T extends Page>(
  pages: readonly T[] | undefined,
  query: string,
  translate: Translator,
  naming: PageNaming,
): ReadonlyArray<{ readonly section: PageSectionKind; readonly pages: readonly T[] }> {
  const search = query.trim().toLowerCase();
  const found = (pages || []).filter(
    (page) =>
      !search ||
      page.name.toLowerCase().includes(search) ||
      pageDisplayLabel(page, translate, naming).toLowerCase().includes(search) ||
      page.route.toLowerCase().includes(search),
  );
  return PAGE_SECTIONS.map((section) => ({
    section,
    pages:
      section === 'pages'
        ? found
            .filter((page) => pageSectionOf(page.name, naming) === 'pages')
            .sort((left, right) => comparePageNames(pageDisplayPath(left.name, naming), pageDisplayPath(right.name, naming)))
        : sectionPages(found, section, translate, naming),
  })).filter((group) => group.pages.length > 0);
}

function filterItems(items: readonly TemplateItem[], query: string): readonly TemplateItem[] {
  const search = query.trim().toLowerCase();
  return search ? items.filter((entry) => entry.name.toLowerCase().includes(search) || entry.route.toLowerCase().includes(search)) : items;
}
