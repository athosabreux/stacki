// A translation dictionary read as its syntax tree: the object literals of a script module or a JSON file, the entry a
// key names in one of them, and the exact splice that adds or removes one entry. translationText.ts decides which
// object is a dictionary and which language an entry belongs to; this module only reads and edits object literals.
//
// Nothing here runs project code. A key is found the way the file writes it: as one property (`"nav.home": …`) or
// as nested ones (`nav: { home: … }`), whichever the file holds. An edit never reprints a file: it replaces the span
// from the object's last property to its closing brace, so indentation, quotes, comments and every other entry stay
// as they were written, and a file that changed since it was read is not written at all.

import { parser } from '@lezer/javascript';
import type { SyntaxNode } from '@lezer/common';
import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import { decodeStringLiteral, encodeStringLiteral, type BoundTextModule, type BoundTextSite, type StringQuote } from './boundText';

const typescript = parser.configure({ dialect: 'ts' });

/** One file read as script. `offset` is added to a node's position to get its place in the file's text. */
export interface TranslationUnit {
  readonly file: string;
  readonly code: string;
  readonly offset: number;
  readonly root: SyntaxNode;
  readonly json: boolean;
}

/** An object literal of a unit: a dictionary, a language's part of one, or one key's entry. */
export interface TranslationObject {
  readonly unit: TranslationUnit;
  readonly node: SyntaxNode;
}

/** New text in place of `[start, end)` of `file`, built around the typed words: `before + literal + after`. */
export interface TranslationInsertion {
  readonly file: string;
  readonly start: number;
  readonly end: number;
  /** What the span holds now, kept to prove the file still holds it before a write. */
  readonly raw: string;
  readonly before: string;
  readonly after: string;
  readonly quote: StringQuote;
}

/** One entry taken out of `file`: every cut is deleted. The cuts do not overlap and are listed in the order they stand. */
export interface TranslationRemoval {
  readonly file: string;
  readonly cuts: readonly TranslationCut[];
}

/** A span to delete, with what it holds now, kept to prove the file still holds it before a write. */
export interface TranslationCut {
  readonly start: number;
  readonly end: number;
  readonly raw: string;
}

const BYTE_ORDER_MARK = '\uFEFF';

/** A script module or JSON file as a unit, or undefined for a file that is neither. */
export function translationUnit(read: BoundTextModule): TranslationUnit | undefined {
  // A byte order mark is not part of the document: it is left out of what is parsed and counted in where things are.
  const mark = read.text.startsWith(BYTE_ORDER_MARK) ? 1 : 0;
  const text = read.text.slice(mark);
  if (/\.json$/i.test(read.file)) {
    // A JSON document is an expression once it stands in parentheses; the one added character is the offset.
    const code = `(${text})`;
    return { file: read.file, code, offset: mark - 1, root: typescript.parse(code).topNode, json: true };
  } else if (/\.(?:[cm]?[jt]s|[jt]sx)$/i.test(read.file)) {
    return { file: read.file, code: text, offset: mark, root: typescript.parse(text).topNode, json: false };
  } else {
    return undefined;
  }
}

/** A file's text as a parser reads it: without the byte order mark a JSON file may start with. */
export function withoutByteOrderMark(text: string): string {
  return text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text;
}

/** An Astro file's frontmatter as a unit, or undefined when the file has none. */
export function translationPageUnit(page: BoundTextModule): TranslationUnit | undefined {
  const mark = page.text.startsWith(BYTE_ORDER_MARK) ? 1 : 0;
  const text = page.text.slice(mark);
  const head = /^---\r?\n/.exec(text);
  if (head === null) {
    return undefined;
  }
  const close = /\r?\n---/.exec(text.slice(head[0].length));
  if (close === null) {
    return undefined;
  }
  const code = text.slice(head[0].length, head[0].length + close.index);
  return { file: page.file, code, offset: head[0].length + mark, root: typescript.parse(code).topNode, json: false };
}

/** One expression (`t("nav.home")`) as a unit of its own. */
export function translationExpressionUnit(expression: string): TranslationUnit {
  return { file: '', code: expression, offset: 0, root: typescript.parse(expression).topNode, json: false };
}

export const sourceOf = (unit: TranslationUnit, node: SyntaxNode): string => unit.code.slice(node.from, node.to);

/** A node's children without comments. */
export function partsOf(node: SyntaxNode): SyntaxNode[] {
  const list: SyntaxNode[] = [];
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    if (!child.name.endsWith('Comment')) {
      list.push(child);
    }
  }
  return list;
}

/** `value as const`, `value satisfies T`, `(value)` and `await value` read as `value`. */
export function unwrapped(node: SyntaxNode): SyntaxNode {
  let current = node;
  // Each pass steps into a child, so the walk ends within the node's own depth.
  for (let inner: SyntaxNode | undefined = innerOf(current); inner !== undefined; inner = innerOf(current)) {
    current = inner;
  }
  return current;
}

function innerOf(node: SyntaxNode): SyntaxNode | undefined {
  const parts = partsOf(node);
  const [first, second] = parts;
  if (node.name === 'ParenthesizedExpression' && parts.length === 3) {
    return second;
  } else if (node.name === 'BinaryExpression' && (second?.name === 'as' || second?.name === 'satisfies')) {
    return first;
  } else if (node.name === 'AwaitExpression') {
    return second;
  } else {
    return undefined;
  }
}

/** A JSON unit's document value. */
export function jsonDocument(unit: TranslationUnit): SyntaxNode | undefined {
  assert(unit.json, 'Only a JSON unit has a document');
  const statement = partsOf(unit.root)[0];
  const parenthesized = statement === undefined ? undefined : partsOf(statement)[0];
  return parenthesized === undefined ? undefined : partsOf(parenthesized)[1];
}

/** The top-level `const` declarations of a unit: each name with the value written for it. */
export function topLevelConstants(unit: TranslationUnit): { readonly name: string; readonly value: SyntaxNode }[] {
  const found: { readonly name: string; readonly value: SyntaxNode }[] = [];
  for (const statement of partsOf(unit.root)) {
    const declaration = statement.name === 'ExportDeclaration' ? statement.getChild('VariableDeclaration') : statement;
    if (declaration?.name !== 'VariableDeclaration') {
      continue;
    }
    const parts = partsOf(declaration);
    const definition = parts.find((part) => part.name === 'VariableDefinition');
    const equals = parts.findIndex((part) => part.name === 'Equals');
    const value = equals === -1 ? undefined : parts[equals + 1];
    if (parts[0]?.name === 'const' && definition !== undefined && value !== undefined) {
      found.push({ name: sourceOf(unit, definition), value });
    }
  }
  return found;
}

/** What `export default` gives, or undefined when the unit has no default export written as a value. */
export function defaultExport(unit: TranslationUnit): SyntaxNode | undefined {
  for (const statement of partsOf(unit.root)) {
    if (statement.name !== 'ExportDeclaration') {
      continue;
    }
    const parts = partsOf(statement);
    const at = parts.findIndex((part) => part.name === 'default');
    const value = at === -1 ? undefined : parts[at + 1];
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

/** One name a unit imports: the local name, the export it reads (`default`, a name, or `*` for a namespace), and the module. */
export interface TranslationImport {
  readonly local: string;
  readonly imported: string;
  readonly spec: string;
}

const IMPORT_LINE = /^import\s+(type\s+)?(?:([A-Za-z_$][\w$]*)\s*,?\s*)?(?:\*\s*as\s+([A-Za-z_$][\w$]*)\s*)?(?:\{([^}]*)\}\s*)?from\s*(['"])([^'"]+)\5/;

/** Every value a unit imports. Type-only imports name no value and are left out. */
export function importsOf(unit: TranslationUnit): TranslationImport[] {
  const found: TranslationImport[] = [];
  for (const statement of partsOf(unit.root)) {
    const match = statement.name === 'ImportDeclaration' ? (IMPORT_LINE.exec(sourceOf(unit, statement)) ?? undefined) : undefined;
    const spec = match?.[6];
    if (match === undefined || spec === undefined || match[1] !== undefined) {
      continue;
    }
    if (match[2] !== undefined) {
      found.push({ local: match[2], imported: 'default', spec });
    }
    if (match[3] !== undefined) {
      found.push({ local: match[3], imported: '*', spec });
    }
    for (const entry of (match[4] ?? '').split(',')) {
      const [imported, local] = entry.trim().split(/\s+as\s+/);
      if (imported !== undefined && imported !== '' && !imported.startsWith('type ')) {
        found.push({ local: (local ?? imported).trim(), imported: imported.trim(), spec });
      }
    }
  }
  return found;
}

/** `export { a as b } from './x'`: where a unit hands on the export `name` from, when it does. */
export function reexportOf(unit: TranslationUnit, name: string): { readonly spec: string; readonly imported: string } | undefined {
  for (const statement of partsOf(unit.root)) {
    if (statement.name !== 'ExportDeclaration') {
      continue;
    }
    const spelled = sourceOf(unit, statement);
    const spec = /\bfrom\s+(['"])([^'"]+)\1/.exec(spelled)?.[2];
    const list = /^export\s*\{([^}]*)\}/.exec(spelled)?.[1];
    if (spec === undefined || list === undefined) {
      continue;
    }
    for (const part of list.split(',')) {
      const [local, exportedName] = part.trim().split(/\s+as\s+/);
      if (local !== undefined && (exportedName ?? local).trim() === name) {
        return { spec, imported: local.trim() };
      }
    }
  }
  return undefined;
}

/** A property of an object literal: its name as the language reads it, and its value (undefined for `{ name }` and a method). */
export interface TranslationProperty {
  readonly node: SyntaxNode;
  readonly name: string;
  readonly value: SyntaxNode | undefined;
}

/** The named properties of an object literal, in the order written. A computed key and a spread have no name and are left out. */
export function propertiesOf(object: TranslationObject): TranslationProperty[] {
  const { unit, node } = object;
  assert(node.name === 'ObjectExpression', 'Properties are read from an object literal');
  const found: TranslationProperty[] = [];
  for (const property of partsOf(node)) {
    if (property.name !== 'Property') {
      continue;
    }
    const parts = partsOf(property);
    const key = parts[0];
    const name =
      key?.name === 'PropertyDefinition' || key?.name === 'Number'
        ? sourceOf(unit, key)
        : key?.name === 'String'
          ? decodeStringLiteral(sourceOf(unit, key))
          : undefined;
    if (name === undefined) {
      continue;
    }
    const colon = parts.findIndex((part) => part.name === ':');
    found.push({ node: property, name, value: colon === -1 ? undefined : parts[colon + 1] });
  }
  return found;
}

/** Whether a spread may supply entries of this object that it does not write out. */
export function hasSpread(object: TranslationObject): boolean {
  return partsOf(object.node).some((property) => property.name === 'Property' && partsOf(property)[0]?.name === 'Spread');
}

/** How a key is written in a dictionary: `['nav.home']` for one property, `['nav', 'home']` for nested ones. */
export type KeySegments = readonly string[];

/**
 * The value the key names in `object`, with the segments the file writes it as. A key is tried as one property first,
 * then split at each of its dots in turn, so a file that mixes both spellings is still read as it is written.
 */
export function findKey(
  object: TranslationObject,
  key: string,
  depth = 0,
): { readonly segments: KeySegments; readonly parent: TranslationObject; readonly property: TranslationProperty } | undefined {
  assert(key.length > 0, 'A dictionary key is not empty');
  // Each level is one object literal inside another, so a file the editor reads at all stays within the tree depth bound.
  if (depth > LIMITS.treeDepthMax) {
    return undefined;
  }
  const properties = propertiesOf(object);
  const whole = onlyNamed(properties, key);
  if (whole !== undefined) {
    return { segments: [key], parent: object, property: whole };
  }
  for (let dot = key.indexOf('.'); dot !== -1; dot = key.indexOf('.', dot + 1)) {
    const head = key.slice(0, dot);
    const rest = key.slice(dot + 1);
    const parent = head === '' || rest === '' ? undefined : onlyNamed(properties, head);
    const inner = parent?.value === undefined ? undefined : unwrapped(parent.value);
    if (inner?.name !== 'ObjectExpression') {
      continue;
    }
    const deeper = findKey({ unit: object.unit, node: inner }, rest, depth + 1);
    if (deeper !== undefined) {
      return { segments: [head, ...deeper.segments], parent: deeper.parent, property: deeper.property };
    }
  }
  return undefined;
}

// The one property of that name. A name written twice is not chosen between.
function onlyNamed(properties: readonly TranslationProperty[], name: string): TranslationProperty | undefined {
  const named = properties.filter((property) => property.name === name);
  return named.length === 1 ? named[0] : undefined;
}

/** Where the walk along known segments ends: at the entry, at the object an entry would have to be added to, or nowhere certain. */
export type SegmentWalk =
  | { readonly kind: 'found'; readonly parent: TranslationObject; readonly property: TranslationProperty }
  | { readonly kind: 'absent'; readonly parent: TranslationObject; readonly rest: KeySegments }
  | { readonly kind: 'unknown' };

/** Follows `segments` through nested object literals. `unknown`: a spread, a duplicate or a value that is no object stands in the way. */
export function walkSegments(object: TranslationObject, segments: KeySegments): SegmentWalk {
  assert(segments.length > 0, 'A key has at least one segment');
  let parent = object;
  for (const [depth, segment] of segments.entries()) {
    const properties = propertiesOf(parent);
    const named = properties.filter((property) => property.name === segment);
    const [property] = named;
    if (named.length > 1) {
      return { kind: 'unknown' };
    } else if (property === undefined) {
      return hasSpread(parent) ? { kind: 'unknown' } : { kind: 'absent', parent, rest: segments.slice(depth) };
    } else if (depth === segments.length - 1) {
      return { kind: 'found', parent, property };
    }
    const inner = property.value === undefined ? undefined : unwrapped(property.value);
    if (inner?.name !== 'ObjectExpression') {
      return { kind: 'unknown' };
    }
    parent = { unit: parent.unit, node: inner };
  }
  return { kind: 'unknown' };
}

/** A string literal as the site an edit replaces, or undefined for anything that is not one plain string. */
export function stringSite(unit: TranslationUnit, value: SyntaxNode | undefined): BoundTextSite | undefined {
  const node = value === undefined ? undefined : unwrapped(value);
  if (node === undefined || (node.name !== 'String' && node.name !== 'TemplateString')) {
    return undefined;
  }
  const raw = sourceOf(unit, node);
  const decoded = decodeStringLiteral(raw);
  if (decoded === undefined) {
    return undefined;
  }
  const first = raw.charAt(0);
  const quote: StringQuote = unit.json ? 'json' : first === "'" ? "'" : first === '`' ? '`' : '"';
  const start = node.from + unit.offset;
  assert(start >= 0, 'A site starts inside its file');
  return { file: unit.file, start, end: node.to + unit.offset, quote, value: decoded, raw };
}

function hasError(node: SyntaxNode): boolean {
  let broken = false;
  node.cursor().iterate((entry) => {
    if (entry.type.isError) {
      broken = true;
    }
    return !broken;
  });
  return broken;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

// The quote a string of `node` is written in: the first property value that is a plain string says it.
function quoteWithin(unit: TranslationUnit, node: SyntaxNode): '"' | "'" | undefined {
  let quote: '"' | "'" | undefined;
  node.cursor().iterate((entry) => {
    if (quote === undefined && entry.name === 'String' && entry.node.prevSibling?.name === ':') {
      quote = unit.code.charAt(entry.from) === "'" ? "'" : '"';
    }
    return quote === undefined;
  });
  return quote;
}

// The quote an added string takes: the object's own, so it matches its neighbours; an object with no string yet takes
// the file's, so a first entry is written as the rest of the file is.
function valueQuoteOf(object: TranslationObject): StringQuote {
  if (object.unit.json) {
    return 'json';
  }
  return quoteWithin(object.unit, object.node) ?? quoteWithin(object.unit, object.unit.root) ?? '"';
}

// A new key spelled as the object's own keys are: bare where they are bare and the name allows it, quoted otherwise.
function keyText(object: TranslationObject, name: string, quote: StringQuote): string {
  if (object.unit.json) {
    return JSON.stringify(name);
  }
  const first = partsOf(object.node)
    .filter((part) => part.name === 'Property')
    .map((property) => partsOf(property)[0])
    .find((key) => key?.name === 'String' || key?.name === 'PropertyDefinition');
  const quoted = first?.name === 'String' ? (object.unit.code.charAt(first.from) === "'" ? "'" : '"') : undefined;
  if (quoted !== undefined) {
    return encodeStringLiteral(name, quoted);
  } else if (IDENTIFIER.test(name)) {
    return name;
  } else {
    return encodeStringLiteral(name, quote === "'" ? "'" : '"');
  }
}

/** The line ending a file is written with: Windows' where it uses it anywhere, else a line feed. */
export function lineEndingOf(code: string): '\r\n' | '\n' {
  return code.includes('\r\n') ? '\r\n' : '\n';
}

/**
 * The splice that adds `path` to the object, the last name holding the typed words (`['en']`, or `['nav', 'home']` where
 * `nav` is missing too). The new entry goes after the last one. Where the object is written over several lines it gets
 * a line of its own, with that line's indentation and the file's line ending, and whatever stood after the last entry
 * on its line (a comment) stays on that line; a trailing comma is kept where the object ends in one. Undefined when the
 * object does not parse cleanly, so nothing is added to code the editor cannot read.
 */
export function insertionInto(object: TranslationObject, path: KeySegments): TranslationInsertion | undefined {
  const { unit, node } = object;
  assert(path.length > 0, 'An added entry has a name');
  assert(node.name === 'ObjectExpression', 'An entry is added to an object literal');
  if (hasError(node)) {
    return undefined;
  }
  const parts = partsOf(node);
  const properties = parts.filter((part) => part.name === 'Property');
  const last = properties[properties.length - 1];
  const quote = valueQuoteOf(object);
  const names = path.map((name) => keyText(object, name, quote));
  const lineEnding = lineEndingOf(unit.code);
  if (last === undefined) {
    if (unit.code.slice(node.from + 1, node.to - 1).trim() !== '') {
      return undefined;
    }
    const entry = entryText(names, undefined, lineEnding);
    return splice(unit, node.from, node.to, `{ ${entry.before}`, `${entry.after} }`, quote);
  }
  const lastAt = parts.indexOf(last);
  const comma = parts[lastAt + 1]?.name === ',' ? parts[lastAt + 1] : undefined;
  const gapStart = parts[lastAt - 1]?.to ?? node.from + 1;
  const gap = unit.code.slice(gapStart, last.from);
  const lineBreak = gap.lastIndexOf('\n');
  const indent = lineBreak === -1 ? undefined : (/[ \t]*$/.exec(gap.slice(lineBreak + 1))?.[0] ?? '');
  const tail = unit.code.slice(comma?.to ?? last.to, node.to);
  const trailing = comma === undefined ? '' : ',';
  if (indent === undefined) {
    const entry = entryText(names, undefined, lineEnding);
    return splice(unit, last.from, node.to, `${sourceOf(unit, last)}, ${entry.before}`, `${entry.after}${trailing}${tail}`, quote);
  }
  const closeIndent = /\n([ \t]*)\}$/.exec(tail)?.[1];
  const step = closeIndent !== undefined && indent.startsWith(closeIndent) && indent.length > closeIndent.length ? indent.slice(closeIndent.length) : '  ';
  const entry = entryText(names, { indent, step }, lineEnding);
  // What follows the last entry on its own line (a comment) belongs to that entry and stays beside it.
  const lineEnd = tail.search(/\r?\n/);
  const beside = lineEnd === -1 ? '' : tail.slice(0, lineEnd);
  const below = lineEnd === -1 ? tail : tail.slice(lineEnd);
  const before = `${sourceOf(unit, last)},${beside}${lineEnding}${indent}${entry.before}`;
  return splice(unit, last.from, node.to, before, `${entry.after}${trailing}${below}`, quote);
}

// `a: { b: ` and ` } }` around the value: nested objects for every name but the last, laid out as their parent is.
function entryText(
  names: readonly string[],
  lines: { readonly indent: string; readonly step: string } | undefined,
  lineEnding: string,
): { readonly before: string; readonly after: string } {
  let before = '';
  let after = '';
  for (const [depth, name] of names.entries()) {
    const innermost = depth === names.length - 1;
    if (innermost) {
      before += `${name}: `;
    } else if (lines === undefined) {
      before += `${name}: { `;
      after = ` }${after}`;
    } else {
      before += `${name}: {${lineEnding}${lines.indent}${lines.step.repeat(depth + 1)}`;
      after = `${lineEnding}${lines.indent}${lines.step.repeat(depth)}}${after}`;
    }
  }
  return { before, after };
}

function splice(unit: TranslationUnit, from: number, to: number, before: string, after: string, quote: StringQuote): TranslationInsertion {
  const start = from + unit.offset;
  assert(start >= 0, 'A splice starts inside its file');
  return { file: unit.file, start, end: to + unit.offset, raw: unit.code.slice(from, to), before, after, quote };
}

// What may follow an entry on its line and still be the entry's own: blanks, then at most one comment.
const OWN_LINE_TAIL = /^[ \t]*(?:\/\/[^\n]*|\/\*(?:[^*\n]|\*(?!\/))*\*\/[ \t]*)?$/;

/**
 * The cuts that take `property` out of its object and nothing else. An entry on a line of its own goes with that line:
 * its comma, the comment beside it and a note directly above it (comment lines that are no group heading), never a
 * neighbour's. An entry written beside others goes with the one comma that
 * separated it. Where the removed entry was the last and had no comma after it, the comma before it goes too, so the
 * file keeps its style and JSON stays JSON. Undefined when the object does not parse cleanly.
 */
export function removalOf(object: TranslationObject, property: TranslationProperty): TranslationRemoval | undefined {
  const { unit, node } = object;
  if (hasError(node)) {
    return undefined;
  }
  const { code } = unit;
  const parts = partsOf(node);
  // A syntax node is a fresh object on every walk, so the entry is found by its place.
  const own = parts.findIndex((part) => part.name === 'Property' && part.from === property.node.from);
  assert(own !== -1, 'A removed entry belongs to its object');
  const entry = parts[own];
  assert(entry !== undefined, 'The entry found has a node');
  const comma = parts[own + 1]?.name === ',' ? parts[own + 1] : undefined;
  const commaBefore = parts[own - 1]?.name === ',' ? parts[own - 1] : undefined;
  const others = parts.filter((part) => part.name === 'Property').length - 1;
  const end = comma?.to ?? entry.to;
  const cut = (from: number, to: number): TranslationCut => {
    assert(from < to, 'A cut takes something out');
    return { start: from + unit.offset, end: to + unit.offset, raw: code.slice(from, to) };
  };
  // The only entry of an object that holds nothing else leaves `{}` behind.
  if (others === 0 && (code.slice(node.from + 1, entry.from) + code.slice(end, node.to - 1)).trim() === '') {
    return { file: unit.file, cuts: [cut(node.from + 1, node.to - 1)] };
  }
  const lineStart = code.lastIndexOf('\n', entry.from - 1) + 1;
  const lineBreak = /\r?\n/.exec(code.slice(end, node.to)) ?? undefined;
  const beside = lineBreak === undefined ? undefined : code.slice(end, end + lineBreak.index);
  const ownLine = lineStart > node.from && code.slice(lineStart, entry.from).trim() === '' && beside !== undefined && OWN_LINE_TAIL.test(beside);
  // The comma that separated a last entry from the one before it has nothing left to separate.
  const orphan = comma === undefined && commaBefore !== undefined ? [cut(commaBefore.from, commaBefore.to)] : [];
  if (ownLine && lineBreak !== undefined) {
    return { file: unit.file, cuts: [...orphan, cut(commentStartAbove(code, lineStart, node.from), end + lineBreak.index + lineBreak[0].length)] };
  }
  if (comma !== undefined) {
    const blanks = /^[ \t]*/.exec(code.slice(comma.to))?.[0].length ?? 0;
    return { file: unit.file, cuts: [cut(entry.from, comma.to + blanks)] };
  }
  if (commaBefore !== undefined && code.slice(commaBefore.to, entry.from).trim() === '') {
    return { file: unit.file, cuts: [cut(commaBefore.from, entry.to)] };
  }
  return { file: unit.file, cuts: [...orphan, cut(entry.from, entry.to)] };
}

// A comment on a line of its own directly above an entry may be a note about that entry, or the heading of a group.
const COMMENT_LINE = /^[ \t]*(?:\/\/[^\n]*|\/\*(?:[^*\n]|\*(?!\/))*\*\/[ \t]*)\r?$/;
// A rule drawn in a comment (`// ── Navigation ───`, `/* ===== */`) marks a heading.
const HEADING_RULE = /[─\-=*#]{3,}/;

// Where the lines to remove with an entry start: at the entry's own line, or at the first of the comment lines that
// stand directly above it when those are a note about this entry alone. They are taken for a heading, and kept, when
// they start a group (a blank line or the object's opening brace stands above them, so the entry is the first of its
// group) or when one of them draws a rule. In doubt the comment stays: a heading lost is worse than a note left.
function commentStartAbove(code: string, lineStart: number, floor: number): number {
  let start = lineStart;
  // Each pass moves one line up, so the walk ends at the object's own first line at the latest.
  while (start > 0) {
    const above = code.lastIndexOf('\n', start - 2) + 1;
    const line = code.slice(above, start - 1);
    if (above <= floor) {
      // The opening brace's own line: whatever was collected starts the object.
      return lineStart;
    } else if (COMMENT_LINE.test(line)) {
      if (HEADING_RULE.test(line.replace(/^[ \t]*(?:\/\/|\/\*)/, '').replace(/\*\/[ \t]*\r?$/, ''))) {
        return lineStart;
      }
      start = above;
    } else {
      // A blank line above the comments makes them a group's heading; a line of code makes them this entry's note.
      return line.trim() === '' ? lineStart : start;
    }
  }
  return lineStart;
}

/** The number of places the parser could not read, to tell an edit that broke a file from one that did not. */
export function errorCount(read: BoundTextModule): number | undefined {
  const unit = translationUnit(read);
  if (unit === undefined) {
    return undefined;
  }
  let count = 0;
  unit.root.cursor().iterate((entry) => {
    if (entry.type.isError) {
      count++;
    }
  });
  return count;
}

/** A function a unit writes at its top level, by name: a declaration, or a const set to an arrow or a function expression. */
export function functionNamed(unit: TranslationUnit, name: string): SyntaxNode | undefined {
  for (const statement of partsOf(unit.root)) {
    const declaration =
      statement.name === 'ExportDeclaration'
        ? (statement.getChild('FunctionDeclaration') ?? statement.getChild('VariableDeclaration') ?? undefined)
        : statement;
    if (declaration?.name === 'FunctionDeclaration') {
      const definition = partsOf(declaration).find((part) => part.name === 'VariableDefinition');
      if (definition !== undefined && sourceOf(unit, definition) === name) {
        return declaration;
      }
    }
  }
  const constant = topLevelConstants(unit).find((entry) => entry.name === name);
  const value = constant === undefined ? undefined : unwrapped(constant.value);
  return value?.name === 'ArrowFunction' || value?.name === 'FunctionExpression' ? value : undefined;
}

/** A name some code reads. `indexed`: it is read into (`ui[lang]`, `ui.en`), as a dictionary is by the function that translates. */
export interface NameUse {
  readonly name: string;
  readonly indexed: boolean;
}

/** Every name the code under `node` reads, once each; a name read into anywhere counts as indexed. */
export function namesUsedIn(unit: TranslationUnit, node: SyntaxNode): NameUse[] {
  const uses = new Map<string, boolean>();
  node.cursor().iterate((entry) => {
    if (entry.name === 'VariableName') {
      const name = unit.code.slice(entry.from, entry.to);
      const parent = entry.node.parent;
      const indexed = parent?.name === 'MemberExpression' && parent.firstChild?.from === entry.from;
      uses.set(name, (uses.get(name) ?? false) || indexed);
    }
  });
  return [...uses].map(([name, indexed]) => ({ name, indexed }));
}

/** How a function offers a second value: `falsy` for `||` (an empty string falls through too), `nullish` for `??`. */
export type FallbackKind = 'falsy' | 'nullish';

/** One place a function reads the same thing twice with a fallback between: `X[a][k] || X[b][k]`, by the name both read from. */
export interface FallbackRead {
  readonly root: string;
  readonly kind: FallbackKind;
}

/** The name a chain of member reads starts from (`ui` in `ui[key]?.[lang]`, `locale` in `locale`), and whether any step is computed. */
export function memberChain(unit: TranslationUnit, node: SyntaxNode): { readonly root: string; readonly computed: boolean } | undefined {
  let current = unwrapped(node);
  let computed = false;
  // Each pass steps into the object a member is read from, so the walk ends with the chain.
  while (current.name === 'MemberExpression') {
    const parts = partsOf(current);
    const object = parts[0];
    if (object === undefined) {
      return undefined;
    }
    computed = computed || parts.some((part) => part.name === '[');
    current = unwrapped(object);
  }
  return current.name === 'VariableName' ? { root: sourceOf(unit, current), computed } : undefined;
}

/**
 * The fallbacks under `node` that read one thing twice: both sides of an `||` or `??` are member reads from the same
 * name, the first of them by a computed step (`ui[lang][key] || ui[defaultLang][key]`, `entry[locale] ?? entry.de`).
 * A fallback between anything else (`lang ?? defaultLang`, a call, the key itself) says nothing about what a missing
 * entry shows and is left out. A name that is a `const` of the function set to a member read (`const entry = ui[key]`)
 * is given as the name that read starts from.
 */
export function fallbackReadsIn(unit: TranslationUnit, node: SyntaxNode): FallbackRead[] {
  const locals = new Map<string, string>();
  const found: FallbackRead[] = [];
  node.cursor().iterate((entry) => {
    if (entry.name === 'VariableDeclaration') {
      const parts = partsOf(entry.node);
      const definition = parts.find((part) => part.name === 'VariableDefinition');
      const equals = parts.findIndex((part) => part.name === 'Equals');
      const value = equals === -1 ? undefined : parts[equals + 1];
      const chain = value === undefined ? undefined : memberChain(unit, value);
      if (definition !== undefined && chain !== undefined && unwrapped(value ?? definition).name === 'MemberExpression') {
        locals.set(sourceOf(unit, definition), chain.root);
      }
    } else if (entry.name === 'BinaryExpression') {
      const [left, operator, right] = partsOf(entry.node);
      const word = operator?.name === 'LogicOp' ? sourceOf(unit, operator) : undefined;
      const first = left === undefined ? undefined : memberChain(unit, left);
      const second = right === undefined ? undefined : memberChain(unit, right);
      const reads = left !== undefined && right !== undefined && unwrapped(left).name === 'MemberExpression' && unwrapped(right).name === 'MemberExpression';
      if ((word === '||' || word === '??') && reads && first !== undefined && second !== undefined && first.root === second.root && first.computed) {
        found.push({ root: first.root, kind: word === '||' ? 'falsy' : 'nullish' });
      }
    }
  });
  return found.map((read) => ({ root: locals.get(read.root) ?? read.root, kind: read.kind }));
}
