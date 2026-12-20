import { useTranslate } from '../../lib/i18n/useTranslate';
import { PanelReadStatus } from '../../ui/PanelReadStatus';
import { usePanelData } from '../../lib/usePanelData';
import { variableCache } from './variableCache';
import { readCSSVariables } from '../../ipc/variablesBridge';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onVariablesChanged } from '../../ipc/editorEnvironment';
import type { VariableFile, VariableGroup, VariableSelection } from '../../ipc/variablesBridge';
import { ChevronRightIcon, HideIcon, PreviewIcon, VariableIcon } from '../../ui/Icons';
import { VariableScopeBadge } from './VariableScopeBadge';
import { variableFileListed, type VariablePlace } from '../../editor/variablePlace';
import { assert } from '../../../shared/core/assert';
import { FileTypeIcon } from '../../ui/ElementIcons';
import { PanelHeader } from '../../ui/PanelHeader';
import { useVariableTreeView, VariableTreeRows, VariableViewToggle } from './VariableTreeRows';
import { filesWithLocalChoice, hasLocalVariables, shownGroups, useLocalVariables, type LocalVariables, type ShownGroup } from './localVariables';

export interface VariablesPanelProps {
  readonly project: { readonly path: string };
  /** Where the user is: a page's or a component's own variables are listed only while it is open (variablePlace.ts). */
  readonly place: VariablePlace;
  readonly selected?: VariableSelection | undefined;
  readonly onSelect: (selection: VariableSelection | undefined) => void;
}

const EMPTY_FILES: readonly VariableFile[] = [];
// Files preserve the author's stylesheet boundaries; groups preserve the rules inside them.
export default function VariablesPanel(props: VariablesPanelProps) {
  // Project navigation starts with fresh file and default-selection state.
  return <VariableFilesPanel key={props.project.path} {...props} />;
}

function VariableFilesPanel(props: VariablesPanelProps) {
  const translate = useTranslate();
  const { selected, onSelect, project, place } = props;
  const [showLocal, setShowLocal] = useLocalVariables(project.path);
  const { state, refresh, files, anyLocal } = useVariableFiles(project.path, place, showLocal);
  // The first frame opens the file the selection (or the default one) is in: opening
  // it from an effect drew the file list for a frame and then swapped in the
  // file's groups, on every open of the panel.
  const [openFile, setOpenFile] = useState<string | undefined>(() => fileToOpen(files, selected, showLocal));
  useDefaultVariableSelection(files, selected, onSelect, showLocal);
  useEffect(() => {
    if (openFile) {
      return;
    }
    // Files that arrive after the first frame (nothing was cached) open the same way.
    if (selected) {
      const rel = fileToOpen(files, selected, showLocal);
      if (rel !== undefined) {
        setOpenFile(rel);
      }
    }
  }, [selected, openFile, files, showLocal]);
  const open = openFile ? files.find((file) => file.rel === openFile) : undefined;
  // The tree is another drawing of the same files; it is offered only where the files span folders.
  const tree = useVariableTreeView(project.path, files, selected?.file);
  return (
    <div className="panel-section grow">
      <PanelHeader
        title={open ? titleOf(open) : translate('variables.title')}
        titleHint={open?.rel}
        back={
          open
            ? {
                label: translate('variables.panel.allFiles'),
                onBack: () => {
                  setOpenFile(undefined);
                  onSelect(undefined);
                },
              }
            : undefined
        }
        actions={
          (!open && tree.applies) || anyLocal ? (
            <>
              {anyLocal && <LocalVariablesToggle local={showLocal} onChange={setShowLocal} />}
              {!open && tree.applies && <VariableViewToggle view={tree.view} onChange={tree.choose} />}
            </>
          ) : undefined
        }
      />
      <div className="panel-body">
        {!open &&
          tree.rows === undefined &&
          files.map((file) => (
            <VariableFileRow key={file.rel} file={file} showLocal={showLocal} selected={selected} onOpen={setOpenFile} onSelect={onSelect} />
          ))}
        {!open && tree.rows !== undefined && (
          <VariableTreeRows
            rows={tree.rows}
            onToggle={tree.toggle}
            renderFile={(file, indentPx) => (
              <VariableFileRow file={file} showLocal={showLocal} selected={selected} onOpen={setOpenFile} onSelect={onSelect} indentPx={indentPx} />
            )}
          />
        )}
        {open &&
          shownGroups(open, showLocal).map(({ group, index }) => (
            <VariableGroupRow key={`${group.label}-${index}`} group={group} file={open.rel} index={index} selected={selected} onSelect={onSelect} />
          ))}
        <PanelReadStatus state={state} label={translate('variables.panel.cssVariables')} retry={refresh} />
        {state.kind === 'ready' && files.length === 0 && <div className="props-empty">{translate('variables.panel.empty', { tag: '<style>' })}</div>}
      </div>
    </div>
  );
}

// The list follows the open file, never the selection: selecting on the canvas
// while the panel is open must not add and drop rows under the pointer.
function useVariableFiles(projectPath: string, place: VariablePlace, showLocal: LocalVariables) {
  const read = useCallback(() => readCSSVariables(projectPath), [projectPath]);
  const { state, refresh } = usePanelData(variableCache, projectPath, read, onVariablesChanged);
  const { openFile, contextPage } = place;
  const listed = useMemo(() => {
    if (state.kind !== 'ready') {
      return EMPTY_FILES;
    }
    const here = { openFile, contextPage };
    return state.value.files.filter((file) => (file.error || (file.count ?? 0) > 0) && variableFileListed(file.rel, here));
  }, [state, openFile, contextPage]);
  const files = useMemo(() => filesWithLocalChoice(listed, showLocal), [listed, showLocal]);
  const anyLocal = useMemo(() => hasLocalVariables(listed), [listed]);
  return { state, refresh, files, anyLocal };
}

// "Show local variables": an eye that is open while they are listed, like Webflow's switches of what a panel lists.
function LocalVariablesToggle({ local, onChange }: { readonly local: LocalVariables; readonly onChange: (local: LocalVariables) => void }) {
  const translate = useTranslate();
  const label = translate('variables.panel.showLocal');
  const shown = local === 'shown';
  return (
    <button type="button" className="ghost" aria-label={label} aria-pressed={shown} data-tooltip={label} onClick={() => onChange(shown ? 'hidden' : 'shown')}>
      {shown ? <PreviewIcon size={14} /> : <HideIcon size={14} />}
    </button>
  );
}

function useDefaultVariableSelection(
  files: readonly VariableFile[],
  selected: VariableSelection | undefined,
  onSelect: VariablesPanelProps['onSelect'],
  showLocal: LocalVariables,
): void {
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) {
      return;
    }
    if (files.length === 0) {
      return;
    }
    // Default once on entry so refreshes cannot undo a deliberate back navigation.
    initialized.current = true;
    if (selected !== undefined) {
      return;
    }
    if (files.length === 1) {
      const file = files[0];
      const first = file === undefined ? undefined : shownGroups(file, showLocal)[0];
      if (file !== undefined && first !== undefined) {
        onSelect({ file: file.rel, index: first.index });
      }
    }
  }, [files, selected, onSelect, showLocal]);
}

interface FileRowProps {
  readonly file: VariableFile;
  readonly showLocal: LocalVariables;
  readonly selected: VariableSelection | undefined;
  readonly onOpen: (file: string) => void;
  readonly onSelect: VariablesPanelProps['onSelect'];
  /** The row's start padding in the tree view; absent in the list, which keeps the row's own. */
  readonly indentPx?: number | undefined;
}
function VariableFileRow({ file, showLocal, selected, onOpen, onSelect, indentPx }: FileRowProps) {
  const translate = useTranslate();
  const groups = shownGroups(file, showLocal);
  const only = onlyGroup(groups);
  return (
    <div
      className={`cms-collection ${file.error ? 'broken' : ''} ${only !== undefined && selected?.file === file.rel && selected.index === only.index ? 'on' : ''}`}
      data-tooltip={file.rel}
      style={indentPx === undefined ? undefined : { paddingInlineStart: indentPx }}
      onClick={() => {
        const first = groups[0];
        if (first === undefined) {
          return;
        }
        if (only === undefined) {
          onOpen(file.rel);
        }
        onSelect({ file: file.rel, index: first.index });
      }}
    >
      <FileTypeIcon name={file.rel} />
      <span className="cms-collection-name">{titleOf(file)}</span>
      {only !== undefined && <VariableScopeBadge scope={only.group.scope} />}
      <span className="cms-collection-count">{file.error ? '' : translate('variables.count', { count: file.count ?? 0 })}</span>
      {only === undefined && (
        <span className="cms-collection-chevron">
          <ChevronRightIcon size={10} />
        </span>
      )}
    </div>
  );
}
interface GroupRowProps {
  readonly group: VariableGroup;
  readonly file: string;
  readonly index: number;
  readonly selected: VariableSelection | undefined;
  readonly onSelect: VariablesPanelProps['onSelect'];
}
function VariableGroupRow({ group, file, index, selected, onSelect }: GroupRowProps) {
  const translate = useTranslate();
  return (
    <div
      className={`cms-collection ${selected && selected.file === file && selected.index === index ? 'on' : ''}`}
      data-tooltip={group.columns.map((column) => column.selector).join(',\n')}
      onClick={() => onSelect({ file, index })}
    >
      <VariableIcon size={14} />
      <span className="cms-collection-name">{group.label}</span>
      <VariableScopeBadge scope={group.scope} />
      <span className="cms-collection-count">
        {group.kind === 'modes' ? translate('variables.modes', { count: group.columns.length }) : translate('variables.count', { count: countOf(group) })}
      </span>
      <span className="cms-collection-chevron">
        <ChevronRightIcon size={10} />
      </span>
    </div>
  );
}
/**
 * The file whose groups the panel opens on: the selection's, or with nothing
 * selected the project's only file (useDefaultVariableSelection selects its first
 * group). A file with one group is never opened: its row is the group.
 */
export function fileToOpen(files: readonly VariableFile[], selected: VariableSelection | undefined, showLocal: LocalVariables = 'shown'): string | undefined {
  const file = selected === undefined ? (files.length === 1 ? files[0] : undefined) : files.find((entry) => entry.rel === selected.file);
  if (file === undefined) {
    return undefined;
  }
  const groups = shownGroups(file, showLocal);
  if (groups.length > 1) {
    return file.rel;
  }
  assert(onlyGroup(groups) !== undefined || groups.length === 0, 'fileToOpen: a file not opened has at most one group');
  return undefined;
}
// The group a file's row stands for when the file lists just one: the row is the group, and opens nothing.
function onlyGroup(groups: readonly ShownGroup[]): ShownGroup | undefined {
  return groups.length === 1 ? groups[0] : undefined;
}
// A file's collection name (`@collection`, else its file name in words); the file name where the scan sent none.
function titleOf(file: VariableFile): string {
  return file.title ?? file.name;
}
function countOf(group: VariableGroup): number {
  return group.blocks.reduce((sum, block) => sum + block.rows.reduce((count, row) => count + row.cells.filter(Boolean).length, 0), 0);
}
