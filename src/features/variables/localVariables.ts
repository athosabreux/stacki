/*
 * Local variables in the Variables panel: the ones only the elements a selector picks read (`.hero_thumbs {
 * --hero-thumbs-width: … }`), which the scan marks `local` (electron/project/cssVarCollections.ts). Like Webflow's
 * variable collections, the panel lists the site's design tokens; a helper an element keeps for itself is hidden
 * until the person turns on "Show local variables", and a file holding nothing else is left out of the list until
 * then. The choice is a way of looking at the panel, remembered per project in this app's local storage
 * (projectPreference.ts), never in a tracked file. A group keeps its index in its file, so a selection made with
 * local variables shown still names the same group when they are hidden again.
 */
import { useCallback, useState } from 'react';
import { loadProjectPreference, saveProjectPreference, type PreferenceStorage, type ProjectPreferenceSpec } from '../../lib/projectPreference';
import type { VariableFile, VariableGroup } from '../../ipc/variablesBridge';

export const LOCAL_VARIABLES_KEY = 'stacki.variablesPanel.showLocal';

/** Projects whose choice is remembered; the least recently changed is forgotten first. */
export const LOCAL_VARIABLES_PROJECTS_MAX = 50;

/** Whether the panel lists local variables. */
export const LOCAL_VARIABLE_VIEWS = ['hidden', 'shown'] as const;
export type LocalVariables = (typeof LOCAL_VARIABLE_VIEWS)[number];

const SPEC: ProjectPreferenceSpec<LocalVariables> = {
  storageKey: LOCAL_VARIABLES_KEY,
  projectsMax: LOCAL_VARIABLES_PROJECTS_MAX,
  parseValue: (stored) => LOCAL_VARIABLE_VIEWS.find((view) => view === stored),
};

/** Whether the project shows local variables; hidden unless the person turned them on. */
export function loadLocalVariables(project: string, storage?: PreferenceStorage): LocalVariables {
  return loadProjectPreference(SPEC, project, storage) ?? 'hidden';
}

export function saveLocalVariables(project: string, local: LocalVariables, storage?: PreferenceStorage): void {
  saveProjectPreference(SPEC, project, local, storage);
}

/** The panel's choice, read before the first frame so remembered local variables never draw a shorter list first. */
export function useLocalVariables(project: string): readonly [LocalVariables, (next: LocalVariables) => void] {
  const [local, setLocal] = useState(() => loadLocalVariables(project));
  const choose = useCallback(
    (next: LocalVariables): void => {
      setLocal(next);
      saveLocalVariables(project, next);
    },
    [project],
  );
  return [local, choose];
}

/** A group the panel lists, with its index in its file (the index a selection names). */
export interface ShownGroup {
  readonly group: VariableGroup;
  readonly index: number;
}

/** The groups of a file the panel lists: all of them, or with local variables hidden, the others. */
export function shownGroups(file: Pick<VariableFile, 'groups'>, local: LocalVariables): readonly ShownGroup[] {
  return file.groups.flatMap((group, index) => (local === 'shown' || group.local !== true ? [{ group, index }] : []));
}

/** Whether any file holds a local group, so the switch is offered only where it changes something. */
export function hasLocalVariables(files: readonly Pick<VariableFile, 'groups'>[]): boolean {
  return files.some((file) => file.groups.some((group) => group.local === true));
}

/**
 * The files the panel lists and the count each shows: a file whose every group is local is left out while local
 * variables are hidden, and the count is of the groups listed. A file the scan could not read is always listed.
 */
export function filesWithLocalChoice(files: readonly VariableFile[], local: LocalVariables): readonly VariableFile[] {
  if (local === 'shown') {
    return files;
  }
  return files.flatMap((file) => {
    if (file.error !== undefined) {
      return [file];
    }
    const shown = shownGroups(file, 'hidden');
    if (shown.length === 0) {
      return [];
    }
    if (shown.length === file.groups.length) {
      return [file];
    }
    return [{ ...file, count: shown.reduce((sum, entry) => sum + countOf(entry.group), 0) }];
  });
}

function countOf(group: VariableGroup): number {
  return group.blocks.reduce((sum, block) => sum + block.rows.reduce((count, row) => count + row.cells.filter((cell) => cell !== undefined).length, 0), 0);
}
