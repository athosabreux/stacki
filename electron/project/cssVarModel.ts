// The model the variables editor shows: one group per set of rules, blocks per
// comment section or prefix, rows and columns of cells (cssVars.ts).

import { variableFiles as fs } from './variableWorkspace';
import path from 'path';
import { runSliced, runSync, type SlicedWork } from '../lib/slicedWork';
import { assert } from '../../shared/core/assert';
import { described, type MessageRef } from '../../shared/properties/i18n/messageRef';
import { toPosix, stylesheetsSliced, type VarEntry, type Rule, readDeclarations } from './cssVarRead';
import { labelForRule, commonStem, namesOf, groupRules, findFamilies, prefixSections } from './cssVarGroups';
import { shortLabel } from '../../shared/properties/variableGroups';
import { resolveValue, colorOf, isUncomputableColor, kindOf, type ValueLookup } from './cssVarValues';
import { astroSourcesSliced, isAstroFile, readAstroVariables, relativeTo, type VariableScope } from './cssVarRegions';
import { breakpointOf, collectionOf, distinctTitles, inCollectionOrder, isLocalRule, modeLabels, type Breakpoint } from './cssVarCollections';

export interface Column {
  readonly id: string;
  readonly label: string;
  readonly selector: string;
  readonly context: readonly string[];
  readonly line: number;
  /** Set on a column that is a `@media` width override of the group's rule, shown beside it (cssVarCollections.ts). */
  readonly breakpoint?: Breakpoint['id'];
}

export interface Cell {
  readonly name: string;
  readonly value: string;
  readonly file: string;
  readonly selector: string;
  readonly valueStart: number;
  readonly valueEnd: number;
  readonly line: number;
  readonly column: string;
  /** The breakpoint of the column it is in, when that column is a `@media` override (its rule is not the group's own). */
  readonly breakpoint?: Breakpoint['id'];
}

export interface Row {
  readonly label: string;
  readonly name?: string;
  // Reassigned centrally in readVariables once cells are described.
  cells: (Cell | undefined)[];
}

export interface Block {
  readonly kind: 'rows' | 'matrix';
  readonly title: string | undefined;
  readonly titleStart?: number;
  readonly titleEnd?: number;
  /** The heading comment in full, when it says more than the title. */
  readonly description?: string;
  readonly rows: Row[];
  readonly columns?: Column[];
}

export interface Group {
  readonly kind: 'modes' | 'single';
  readonly label: string;
  readonly columns: Column[];
  readonly blocks: Block[];
  /** Who a `<style>` block's variables reach; absent for a stylesheet's, which are project CSS. */
  readonly scope?: VariableScope;
  /** Variables only the elements its selector picks read (`.hero { --hero-width }`); the panel hides them until asked. */
  readonly local?: true;
}

export interface FileModel {
  readonly rel: string;
  readonly name: string;
  /** The collection name the panel shows: `@collection` in the file's top comment, else the file name in words. */
  readonly title: string;
  /** `@order` in that comment: where the collection sorts. */
  readonly order?: number;
  readonly groups: Group[];
  readonly error?: string;
  /** The reference the panel translates `error` from; absent for text received from elsewhere. */
  readonly errorRef?: MessageRef | undefined;
  readonly count?: number;
  declarations?: Rule[];
}

// A variable entry with the rule it came from attached, so a move can look the
// declaration up by selector after the model has travelled to the renderer.
export interface TaggedVar extends VarEntry {
  readonly selector: string;
}

export function buildGroup(members: readonly Rule[], file: string): Group {
  assert(members.length > 0, 'buildGroup: a group has at least one rule');
  // Modes are named as Webflow names them ("Base", "Dark"), where every rule says which mode it is.
  const modes = members.length > 1 ? modeLabels(members) : undefined;
  const columns = members.map((rule, index) => ({
    id: `${index}`,
    label: modes?.[index] ?? labelForRule(rule),
    selector: rule.selector,
    context: rule.context,
    line: rule.line,
  }));
  const byName = members.map((rule): Map<string, TaggedVar> => {
    const map = new Map<string, TaggedVar>();
    for (const entry of rule.entries) {
      if (entry.kind === 'var') {
        map.set(entry.name, { ...entry, selector: rule.selector });
      }
    }
    return map;
  });

  if (members.length > 1) {
    const group = modesGroup(columns, byName, file, members);
    // The group is still named for what the rules share ("Color mode"), not for its first mode.
    const named = members.map(labelForRule);
    const label = commonStem(named) || (named[0] ?? group.label);
    return { ...group, label, ...localOf(members) };
  }
  // One rule: comments are headings, and the names inside each heading may form
  // tables of their own.
  const rule = members[0];
  if (!rule) {
    return { kind: 'single', label: '', columns, blocks: [] };
  }
  const blocks = commentSections(rule).flatMap((section) => sectionBlocks(section, rule, byName[0], file));
  return { kind: 'single', label: labelForRule(rule), columns, blocks, ...localOf(members) };
}

// A group is local when every one of its rules is (cssVarCollections.ts): one root or mode rule makes it the page's.
function localOf(members: readonly Rule[]): { readonly local?: true } {
  return members.every(isLocalRule) ? { local: true } : {};
}

// Several rules declaring the same names: the columns are the modes, so the names are the rows.
// Sub-sections are the rules' comment headings where they have any, as in a one-rule file; else shared prefixes.
export function modesGroup(columns: Column[], byName: readonly Map<string, TaggedVar>[], file: string, rules: readonly Rule[] = []): Group {
  const cellsFor = (name: string): (Cell | undefined)[] => byName.map((map, index) => cellFor(map, name, file, columns[index]?.id ?? ''));
  const headed = modeSections(rules);
  if (headed !== undefined) {
    return {
      kind: 'modes',
      label: commonStem(columns.map((column) => column.label)) || (columns[0]?.label ?? ''),
      columns,
      // A heading here is the same comment in several rules, so it is shown, not renamed in one of them.
      blocks: headed.map((section) => ({
        kind: 'rows',
        title: section.title,
        rows: section.names.map((name) => ({ label: shortLabel(name), name, cells: cellsFor(name) })),
        ...descriptionOf(section),
      })),
    };
  }
  const names: string[] = [];
  for (const map of byName) {
    for (const name of map.keys()) {
      if (!names.includes(name)) {
        names.push(name);
      }
    }
  }
  const blocks: Block[] = [];
  const { loose, sections } = prefixSections(names);
  if (loose.length) {
    blocks.push({
      kind: 'rows',
      title: undefined,
      rows: loose.map((name) => ({ label: shortLabel(name), name, cells: cellsFor(name) })),
    });
  }
  for (const [prefix, group] of sections) {
    blocks.push({
      kind: 'rows',
      title: prefix,
      rows: group.map((name) => ({
        label: shortLabel(name, prefix),
        name,
        cells: cellsFor(name),
      })),
    });
  }
  const firstLabel = columns[0]?.label ?? '';
  return {
    kind: 'modes',
    label: commonStem(columns.map((column) => column.label)) || firstLabel,
    columns,
    blocks,
  };
}

// The comment headings of several rules that are modes of one another, merged by title in the order the rules
// give them: a heading the dark rule repeats is one heading, and a name only the dark rule declares joins the
// heading it sits under there. Undefined when no rule has a heading, so the prefixes are the sections as before.
function modeSections(rules: readonly Rule[]): CommentSection[] | undefined {
  const all = rules.map(commentSections);
  if (!all.some((sections) => sections.some((section) => section.title !== undefined))) {
    return undefined;
  }
  const merged: CommentSection[] = [];
  const placed = new Set<string>();
  for (const sections of all) {
    for (const section of sections) {
      const fresh = section.names.filter((name) => !placed.has(name));
      for (const name of fresh) {
        placed.add(name);
      }
      const same = merged.find((candidate) => candidate.title === section.title);
      if (same === undefined) {
        merged.push({ title: section.title, ...descriptionOf(section), names: fresh });
      } else {
        same.names.push(...fresh);
      }
    }
  }
  return merged.filter((section) => section.names.length > 0);
}

// The names under one comment heading of a rule, with the heading's span in the file.
export interface CommentSection {
  title: string | undefined;
  titleStart?: number;
  titleEnd?: number;
  description?: string;
  names: string[];
}

export function commentSections(rule: Rule): CommentSection[] {
  const sections: CommentSection[] = [];
  let current: CommentSection = { title: undefined, names: [] };
  for (const entry of rule.entries) {
    if (entry.kind === 'comment') {
      // A heading with nothing under it is kept. It used to be dropped, which
      // was tidy right up until the panel grew a way to MAKE one: a new group
      // starts empty, and a group you cannot see is one you cannot fill.
      // (Untitled runs with no names are still nothing at all.)
      if (current.names.length || current.title !== undefined) {
        sections.push(current);
      }
      current = {
        title: entry.text,
        titleStart: entry.textStart,
        titleEnd: entry.textEnd,
        ...(entry.description === undefined ? {} : { description: entry.description }),
        names: [],
      };
      continue;
    }
    current.names.push(entry.name);
  }
  if (current.names.length || current.title !== undefined) {
    sections.push(current);
  }
  return sections;
}

// One heading's blocks: a matrix per family its names form, then a list of whatever is left.
export function sectionBlocks(section: CommentSection, rule: Rule, map: Map<string, TaggedVar> | undefined, file: string): Block[] {
  const blocks: Block[] = [];
  const { families, used } = findFamilies(section.names);
  const claimed = new Set<string>();
  for (const family of families) {
    const rows: Row[] = [];
    if (family.self) {
      rows.push({
        label: 'value',
        cells: family.prefixes.map((prefix) => cellFor(map, `--${prefix}`, file, '0')),
      });
      for (const prefix of family.prefixes) {
        claimed.add(`--${prefix}`);
      }
    }
    for (const suffix of family.rows) {
      rows.push({
        label: suffix,
        cells: family.prefixes.map((prefix) => cellFor(map, `--${prefix}-${suffix}`, file, '0')),
      });
      for (const prefix of family.prefixes) {
        claimed.add(`--${prefix}-${suffix}`);
      }
    }
    blocks.push({
      kind: 'matrix',
      title: section.title,
      columns: family.prefixes.map((prefix): Column => ({
        id: prefix,
        label: prefix,
        selector: rule.selector,
        context: rule.context,
        line: rule.line,
      })),
      rows: rows.filter((row) => row.cells.some(Boolean)),
      // The inner sections of a one-rule file carry their comment's span so
      // the heading can be renamed in place; a comment-less section has none.
      ...(section.titleStart !== undefined ? { titleStart: section.titleStart, titleEnd: section.titleEnd } : {}),
      ...descriptionOf(section),
    });
  }
  const leftovers = section.names.filter((name) => !claimed.has(name) && !used.has(name));
  if (leftovers.length || (!families.length && section.title !== undefined)) {
    blocks.push({
      kind: 'rows',
      title: families.length ? undefined : section.title,
      rows: leftovers.map((name) => ({
        label: shortLabel(name),
        name,
        cells: [cellFor(map, name, file, '0')],
      })),
      ...(families.length ? {} : { titleStart: section.titleStart, titleEnd: section.titleEnd }),
      ...(families.length ? {} : descriptionOf(section)),
    });
  }
  return blocks;
}

/**
 * A stylesheet's groups, with each `@media` width rule that only redefines names of a one-rule group (the same
 * selector, outside any at-rule) shown as that group's breakpoint column ("Tablet") instead of as a group of its own,
 * the way Webflow shows a variable's value per breakpoint. A width rule that declares a name the group has not, or
 * one the group shows in a family table, stays a group of its own.
 */
export function withBreakpoints(sets: readonly Rule[][], file: string): Group[] {
  const built = sets.map((members) => buildGroup(members, file));
  const overrides = new Map<number, { readonly rule: Rule; readonly breakpoint: Breakpoint }[]>();
  const absorbed = new Set<number>();
  sets.forEach((members, index) => {
    const [rule, ...more] = members;
    const breakpoint = rule === undefined || more.length > 0 ? undefined : breakpointOf(rule.context);
    if (rule === undefined || breakpoint === undefined) {
      return;
    }
    const target = sets.findIndex((candidate, at) => {
      const [base, ...others] = candidate;
      return others.length === 0 && base !== undefined && base.context.length === 0 && sameSelectors(base, rule) && listsAll(built[at], namesOf(rule));
    });
    if (target === -1) {
      return;
    }
    const known = overrides.get(target) ?? [];
    // Two rules for one breakpoint would be two columns of one name; the second stays a group of its own.
    if (known.some((entry) => entry.breakpoint.id === breakpoint.id)) {
      return;
    }
    overrides.set(target, [...known, { rule, breakpoint }]);
    absorbed.add(index);
  });
  assert(absorbed.size === [...overrides.values()].reduce((sum, list) => sum + list.length, 0), 'Each absorbed rule is one column');
  return built.flatMap((group, index) => {
    if (absorbed.has(index)) {
      return [];
    }
    const extra = overrides.get(index);
    return [extra === undefined ? group : withBreakpointColumns(group, extra, file)];
  });
}

// The base group with a column per breakpoint, widest screen first, and a cell in it for every name the breakpoint redefines.
function withBreakpointColumns(group: Group, overrides: readonly { readonly rule: Rule; readonly breakpoint: Breakpoint }[], file: string): Group {
  const sorted = [...overrides].sort((left, right) => left.breakpoint.rank - right.breakpoint.rank);
  const extra = sorted.map(({ rule, breakpoint }) => {
    const map = new Map<string, TaggedVar>();
    for (const entry of rule.entries) {
      if (entry.kind === 'var') {
        map.set(entry.name, { ...entry, selector: rule.selector });
      }
    }
    // The at-rule is the column's id: unique in the file, so a cell finds its own column (liveVariableEdits.ts).
    const column: Column = {
      id: rule.context.join(' '),
      label: breakpoint.label,
      selector: rule.selector,
      context: rule.context,
      line: rule.line,
      breakpoint: breakpoint.id,
    };
    return { column, map };
  });
  const base = group.columns[0];
  assert(base !== undefined, 'A one-rule group has its column');
  return {
    ...group,
    columns: [{ ...base, label: 'Base' }, ...extra.map((entry) => entry.column)],
    blocks: group.blocks.map((block) =>
      block.kind === 'matrix'
        ? block
        : {
            ...block,
            rows: block.rows.map((row) => ({
              ...row,
              cells: [
                ...row.cells,
                ...extra.map(({ column, map }) => {
                  const cell = row.name === undefined ? undefined : cellFor(map, row.name, file, column.id);
                  return cell === undefined || column.breakpoint === undefined ? undefined : { ...cell, breakpoint: column.breakpoint };
                }),
              ],
            })),
          },
    ),
  };
}

function sameSelectors(left: Rule, right: Rule): boolean {
  const key = (rule: Rule) =>
    [...(rule.selectors.length > 0 ? rule.selectors : [rule.selector])]
      .map((selector) => selector.replace(/\s+/g, ' ').trim())
      .sort()
      .join(',');
  return key(left) === key(right);
}

// Whether every name is a row of its own in the group's lists (not a column of a family table).
function listsAll(group: Group | undefined, names: readonly string[]): boolean {
  const listed = new Set(
    group?.blocks.flatMap((block) => (block.kind === 'rows' ? block.rows.flatMap((row) => (row.name === undefined ? [] : [row.name])) : [])),
  );
  return names.length > 0 && names.every((name) => listed.has(name));
}

// A heading's description as a field to spread in, or nothing when it has none.
function descriptionOf(section: CommentSection): { readonly description?: string } {
  return section.description === undefined ? {} : { description: section.description };
}

export function cellFor(map: Map<string, TaggedVar> | undefined, name: string, file: string, column: string): Cell | undefined {
  const entry = map?.get(name);
  if (!entry) {
    return undefined;
  }
  return {
    name,
    value: entry.value,
    file,
    selector: entry.selector,
    valueStart: entry.valueStart,
    valueEnd: entry.valueEnd,
    line: entry.line,
    column,
  };
}

export interface DescribedCell extends Cell {
  // Absent rather than undefined, so the cell a renderer parses back is the cell sent.
  readonly ref?: string;
  readonly resolved?: string;
  readonly color?: string;
  readonly unknownColor: boolean;
  readonly kind: string;
}

// A cell's value said three ways: what the file holds, what it comes out as,
// and what color to draw beside it (if any).
export function describeCell(cell: Cell | undefined, map: ValueLookup): DescribedCell | undefined {
  if (!cell) {
    return undefined;
  }
  const single = String(cell.value)
    .trim()
    .match(/^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/);
  const resolved = resolveValue(cell.value, map);
  const ref = single?.[1];
  const color = colorOf(resolved);
  return {
    ...cell,
    // A value that is nothing but another variable is shown as that variable's
    // name — which is what the author wrote, and what they would search for.
    ...(ref === undefined ? {} : { ref }),
    ...(resolved === cell.value ? {} : { resolved }),
    ...(color === undefined ? {} : { color }),
    unknownColor: isUncomputableColor(resolved),
    kind: kindOf(cell.value, resolved),
  };
}

// Shared with the variable picker, so both name a variable the same way under its group.
export { shortLabel };

/**
 * Every stylesheet and Astro `<style>` block in the project that declares custom
 * properties, as groups of tables. Files with none are left out — a variables
 * panel is a place to find variables, not a file browser. Stylesheets come first:
 * where a name is declared in both, the stylesheet is the project-wide answer.
 */
export interface VariablesModel {
  files: FileModel[];
  values: Record<string, string>;
}

export function* variablesSliced(projectPath: string): SlicedWork<VariablesModel> {
  const files: FileModel[] = [];
  for (const abs of yield* stylesheetsSliced(projectPath)) {
    // One stylesheet is one unit: a project with thousands of them is a longer run, never a refusal.
    yield;
    let text: string;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const rel = toPosix(path.relative(projectPath, abs));
    let rules: Rule[];
    try {
      rules = readDeclarations(text);
    } catch (error: unknown) {
      const parseFailure = described('variables.error.parse', { detail: error instanceof Error ? error.message : String(error) });
      files.push({
        rel,
        name: path.basename(abs),
        ...collectionOf(text, path.basename(abs)),
        error: parseFailure.message,
        errorRef: parseFailure.messageRef,
        groups: [],
      });
      continue;
    }
    if (!rules.length) {
      continue;
    }
    const groups = withBreakpoints(groupRules(rules), rel);
    files.push({
      rel,
      name: path.basename(abs),
      ...collectionOf(text, path.basename(abs)),
      groups,
      declarations: rules,
      count: rules.reduce((sum, rule) => sum + namesOf(rule).length, 0),
    });
  }
  const ordered = distinctTitles(inCollectionOrder(files));
  files.length = 0;
  files.push(...ordered, ...(yield* readAstroFiles(projectPath)));
  // Values reference each other across files as freely as within one, so the
  // map every value is resolved against is the project's, not the file's.
  const map = new Map<string, string>();
  for (const file of files) {
    for (const rule of file.declarations || []) {
      for (const entry of rule.entries) {
        if (entry.kind === 'var') {
          // A `<style>` block's value holds where the block is rendered, so it
          // answers only for a name no stylesheet declares.
          if (!isAstroFile(file.rel) || !map.has(entry.name)) {
            map.set(entry.name, entry.value);
          }
        }
      }
    }
  }
  const values = Object.fromEntries(map);
  const scopes = variableScopes(files);
  for (const file of files) {
    delete file.declarations;
    for (const group of file.groups) {
      for (const block of group.blocks) {
        for (const row of block.rows) {
          row.cells = row.cells.map((cell) => describeCell(cell, cell === undefined ? map : scopes.mapFor(cell)));
        }
      }
    }
    yield;
  }
  return { files, values };
}

export function readVariables(projectPath: string): VariablesModel {
  return runSync(variablesSliced(projectPath));
}

export function readVariablesSliced(projectPath: string): Promise<VariablesModel> {
  return runSliced(variablesSliced(projectPath));
}

// One model per Astro file whose `<style>` blocks declare custom properties. Its
// offsets are the file's, so a cell is written back exactly as a stylesheet's is.
function* readAstroFiles(projectPath: string): SlicedWork<FileModel[]> {
  const files: FileModel[] = [];
  for (const abs of yield* astroSourcesSliced(projectPath)) {
    yield;
    let text: string;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const rel = relativeTo(projectPath, abs);
    // Two pages are often both `index.astro`; the folder tells them apart.
    const name = rel.replace(/^src\//, '');
    const read = readAstroVariables(rel, text);
    if (read.kind === 'error') {
      // A reference from the reader already names the whole sentence; one without it is wrapped as the English always was.
      const parseFailure = described('variables.error.parse', { detail: read.message });
      files.push({ rel, name, title: name, error: parseFailure.message, errorRef: read.messageRef ?? parseFailure.messageRef, groups: [] });
    } else if (read.kind === 'rules') {
      const rules = read.sections.flatMap((section) => section.rules);
      assert(rules.length > 0, 'readAstroFiles: a read with sections holds rules');
      // A `<style>` block is listed only where its page or component is open (variablePlace.ts), so its element
      // variables are that page's own and never hidden as local.
      const groups = read.sections.flatMap((section) =>
        groupRules(section.rules).map((members) => {
          const built = buildGroup(members, rel);
          return { kind: built.kind, label: built.label, columns: built.columns, blocks: built.blocks, scope: section.scope };
        }),
      );
      // A page's or component's styles are named by its path: two pages are often both `index.astro`.
      files.push({ rel, name, title: name, groups, declarations: rules, count: rules.reduce((sum, rule) => sum + namesOf(rule).length, 0) });
    }
  }
  return files;
}

// The map a cell resolves against: the base values, overlaid with what the
// cell's own rule (its selector, under its at-rules) declares. One flat map let
// the last theme in the project answer for every column, so a light row's
// `var(--surface)` was drawn in the dark theme's color (issue #69). The base is
// what rules outside any at-rule declare first; a theme overrides it after.
//
// A `<style>` block is its own scope, overlaid with the rest of its file: a page's
// `:root` must not answer for a stylesheet's `:root`, nor for another page's.
// Stylesheets are read first, so they are the base wherever a name is in both.
function variableScopes(files: readonly FileModel[]) {
  const base = new Map<string, string>();
  const fallback = new Map<string, string>();
  const scopes = new Map<string, Map<string, string>>();
  const scopeOfEntry = new Map<string, string>();
  const fileBases = new Map<string, Map<string, string>>();
  for (const file of files) {
    const astro = isAstroFile(file.rel);
    const fileBase = new Map<string, string>();
    if (astro) {
      fileBases.set(file.rel, fileBase);
    }
    for (const rule of file.declarations || []) {
      const scope = `${astro ? file.rel : ''}\n${rule.context.join('\n')}\n${rule.selector}`;
      const declared = scopes.get(scope) ?? new Map<string, string>();
      scopes.set(scope, declared);
      for (const entry of rule.entries) {
        if (entry.kind !== 'var') {
          continue;
        }
        declared.set(entry.name, entry.value);
        scopeOfEntry.set(`${file.rel}:${entry.valueStart}`, scope);
        if (!fallback.has(entry.name)) {
          fallback.set(entry.name, entry.value);
        }
        if (rule.context.length === 0) {
          if (!base.has(entry.name)) {
            base.set(entry.name, entry.value);
          }
          if (!fileBase.has(entry.name)) {
            fileBase.set(entry.name, entry.value);
          }
        }
      }
    }
  }
  assert(base.size <= fallback.size, 'Base values are a subset of every declared name');
  // A cell's map is its scope's declarations over the file's base, the project's base and then any declaration. It is read
  // through layers rather than copied: a copy per scope is the whole project's names once per scope, which for a stylesheet
  // of tens of thousands of rules (each its own scope) is quadratic memory.
  const layered = new Map<string, ValueLookup>();
  const mapFor = (cell: Cell): ValueLookup => {
    const scope = scopeOfEntry.get(`${cell.file}:${cell.valueStart}`);
    assert(scope !== undefined, 'Every described cell was read from a rule');
    const known = layered.get(scope);
    if (known !== undefined) {
      return known;
    }
    const layers: readonly ValueLookup[] = [
      scopes.get(scope) ?? new Map<string, string>(),
      fileBases.get(cell.file) ?? new Map<string, string>(),
      base,
      fallback,
    ];
    const lookup: ValueLookup = {
      get(name: string): string | undefined {
        for (const layer of layers) {
          const found = layer.get(name);
          if (found !== undefined) {
            return found;
          }
        }
        return undefined;
      },
    };
    assert(lookup.get(cell.name) !== undefined, 'A cell resolves in a scope that declares it');
    layered.set(scope, lookup);
    return lookup;
  };
  return { mapFor };
}
