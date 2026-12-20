// The state of the Pages panel's Select mode: whether it is on, what is ticked, and what a click, a Shift-click and
// Select all do. The rules are the pure functions of pageSelection.ts; this holds them to React state. Nothing is
// persisted: leaving the mode, or a deletion, empties the selection, and a scan that drops a page drops its tick.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PageOrder } from '../../../shared/properties/pageOrder';
import type { ScanPage } from '../../../shared/properties/projectScan';
import type { HiddenFolders, PageTreeNode } from './pageTree';
import {
  buildSectionedSelectionIndex,
  buildSelectionIndex,
  NO_SELECTION,
  pageSelectionRows,
  partialFolders,
  pruneSelection,
  selectAllRows,
  selectRange,
  toggleRow,
  visibleTreeRows,
  type Selection,
  type SelectionIndex,
  type SelectionRow,
} from './pageSelection';

export interface PageSelectionModel {
  readonly active: boolean;
  readonly selected: Selection;
  readonly partial: ReadonlySet<string>;
  readonly index: SelectionIndex;
  /** Whether every row that can be ticked among those shown is. */
  readonly allShown: boolean;
  readonly start: () => void;
  readonly stop: () => void;
  /** A click on a row; `extend` (Shift) ticks the rows between it and the last click. */
  readonly click: (key: string, extend: boolean) => void;
  /** Ticks every row shown, or clears them when all already are. */
  readonly toggleAll: () => void;
  readonly selectAll: () => void;
}

export function usePageSelection(input: {
  /** Every page and folder: what can be ticked, and what a folder's tick holds. */
  readonly tree: PageTreeNode;
  /** The tree the "Pages" section draws (pagesSectionTree); the whole tree when the panel has no sections. */
  readonly shownTree?: PageTreeNode | undefined;
  /** The rows of the flat sections below it (templates, utility pages), in the order drawn. */
  readonly sectionRows?: readonly SelectionRow[] | undefined;
  /** The top-level folders the panel does not draw: no rows to tick, their pages ticked at the top level. */
  readonly hidden: HiddenFolders;
  readonly order: PageOrder;
  readonly collapsed: ReadonlySet<string>;
  readonly searchResults: readonly ScanPage[] | undefined;
}): PageSelectionModel {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState<Selection>(NO_SELECTION);
  const anchor = useRef<string | undefined>(undefined);
  // In sections, only what is drawn can be ticked; a folded section's ticks fall away with its keys (pruneSelection below).
  const index = useMemo(
    () =>
      input.shownTree === undefined
        ? buildSelectionIndex(input.tree, input.hidden)
        : buildSectionedSelectionIndex(
            input.tree,
            input.shownTree,
            (input.sectionRows ?? []).map((row) => row.key),
            input.hidden,
          ),
    [input.hidden, input.tree, input.shownTree, input.sectionRows],
  );
  // Rows are only needed while selecting: a panel that is not in the mode builds none.
  const rows = useMemo<readonly SelectionRow[]>(() => {
    if (!active) {
      return [];
    }
    if (input.searchResults !== undefined) {
      return pageSelectionRows(input.searchResults);
    }
    return [...visibleTreeRows(input.shownTree ?? input.tree, input.order, input.collapsed, input.hidden), ...(input.sectionRows ?? [])];
  }, [active, input.collapsed, input.hidden, input.order, input.searchResults, input.tree, input.shownTree, input.sectionRows]);
  const partial = useMemo(() => partialFolders(index, selected), [index, selected]);

  useEffect(() => {
    setSelected((previous) => (previous.size === 0 ? previous : pruneSelection(index, previous)));
  }, [index]);

  const start = useCallback(() => {
    anchor.current = undefined;
    setSelected(NO_SELECTION);
    setActive(true);
  }, []);
  const stop = useCallback(() => {
    anchor.current = undefined;
    setSelected(NO_SELECTION);
    setActive(false);
  }, []);
  const click = useCallback(
    (key: string, extend: boolean) => {
      const from = anchor.current;
      setSelected((previous) => (extend && from !== undefined ? selectRange(index, previous, rows, from, key) : toggleRow(index, previous, key)));
      if (!extend || from === undefined) {
        anchor.current = key;
      }
    },
    [index, rows],
  );
  const selectAll = useCallback(() => setSelected((previous) => selectAllRows(index, previous, rows)), [index, rows]);
  const allShown = useMemo(
    () => rows.length > 0 && rows.every((row) => selected.has(row.key) || index.refused.has(row.key)) && rows.some((row) => !index.refused.has(row.key)),
    [index, rows, selected],
  );
  const toggleAll = useCallback(() => {
    if (allShown) {
      setSelected(NO_SELECTION);
    } else {
      selectAll();
    }
  }, [allShown, selectAll]);

  return { active, selected, partial, index, allShown, start, stop, click, toggleAll, selectAll };
}
