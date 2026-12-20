// A list of plain strings in an astro.config (`locales: ["de", "en"]`) changed by one item, as a person would: a new
// item written after the last one, or one item taken out, and every other byte left as it was. The shared engine
// (configPaths.ts) replaces a whole value; for a list that grows by items at its end or loses one item, that would
// fold a list written over several lines onto one and drop the comments between its items. This module finds that
// smaller edit, or says there is none, and the engine then replaces the value as before.
//
// A list is only edited here when every item is a string literal: a spread, a call or a name is code, and the engine
// never rewrites code. What the edit gives is read back by the engine, as every write is.
import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import type { Literal } from './configAst';
import { lineIndent, type TextEdit, type TextStyle } from './configEdit';

/** The smaller edit that turns `current` into `next` in the list literal `list`, or undefined when there is none. */
export function listItemsEdit(
  text: string,
  source: ts.SourceFile,
  list: ts.Expression,
  current: Literal,
  next: Literal,
  style: TextStyle,
): TextEdit | undefined {
  if (!ts.isArrayLiteralExpression(list)) {
    return undefined;
  }
  const before = stringItems(current);
  const after = stringItems(next);
  if (before === undefined || after === undefined || !list.elements.every((element) => ts.isStringLiteralLike(element))) {
    return undefined;
  }
  // The written items are what was read, one for one: anything else is a list this module does not know.
  if (list.elements.length !== before.length) {
    return undefined;
  }
  const appended = after.length > before.length && before.every((item, index) => after[index] === item);
  if (appended) {
    return appendedItems(text, source, list, after.slice(before.length), style);
  }
  const removedAt = before.length === after.length + 1 ? removedIndex(before, after) : undefined;
  if (removedAt !== undefined) {
    return removedItem(text, source, list, removedAt);
  }
  return undefined;
}

function stringItems(value: Literal): readonly string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      return undefined;
    }
    items.push(item);
  }
  return items;
}

// The one index whose removal from `before` leaves `after`; undefined when no single removal does.
function removedIndex(before: readonly string[], after: readonly string[]): number | undefined {
  for (let index = 0; index < before.length; index += 1) {
    const rest = [...before.slice(0, index), ...before.slice(index + 1)];
    if (rest.every((item, at) => after[at] === item)) {
      return index;
    }
  }
  return undefined;
}

// A string in the quote the list's own items use, else the file's.
function itemCode(value: string, list: ts.ArrayLiteralExpression, source: ts.SourceFile, style: TextStyle): string {
  const first = list.elements[0];
  const quote = first === undefined ? style.quote : first.getText(source).startsWith('"') ? '"' : "'";
  const json = JSON.stringify(value).replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  return quote === '"' ? json : `'${json.slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'")}'`;
}

// New items after the last one. A list written over several lines gets a line per item, indented as its last item and
// with the file's line ending; whatever stood after the last item on its line (a comment) stays on that line, and a
// trailing comma stays at the end. A list on one line gets `, "fr"` after its last item.
function appendedItems(text: string, source: ts.SourceFile, list: ts.ArrayLiteralExpression, added: readonly string[], style: TextStyle): TextEdit | undefined {
  assert(added.length > 0, 'An append adds an item');
  const codes = added.map((item) => itemCode(item, list, source, style));
  const last = list.elements[list.elements.length - 1];
  const close = list.end - 1;
  assert(text.charAt(close) === ']', 'A list literal ends at its bracket');
  if (last === undefined) {
    // An empty list: the items go inside the brackets, on the bracket's line unless something is written there.
    const inner = text.slice(list.getStart(source) + 1, close);
    return inner.trim() === '' ? { start: list.getStart(source), end: list.end, text: `[${codes.join(', ')}]` } : undefined;
  }
  const lastEnd = last.end;
  const afterLast = text.slice(lastEnd, close);
  const comma = /^\s*,/.exec(afterLast);
  const multiline = text.slice(list.getStart(source), close).includes('\n') && /\n[ \t]*$/.test(text.slice(list.getStart(source), close));
  if (!multiline) {
    // `["de", "en"]` or `["de", "en",]`: the new items follow the last one, before any trailing comma.
    return { start: lastEnd, end: lastEnd, text: codes.map((code) => `, ${code}`).join('') };
  }
  const indent = lineIndent(text, last.getStart(source));
  const lineEnd = text.indexOf('\n', lastEnd);
  assert(lineEnd !== -1, 'A list written over lines has a line after its last item');
  const lineEndAt = text.charAt(lineEnd - 1) === '\r' ? lineEnd - 1 : lineEnd;
  // A block comment that opens after the last item and closes on a later line: a new line would land inside it.
  const rest = text.slice(lastEnd, lineEndAt);
  if (rest.lastIndexOf('/*') > rest.lastIndexOf('*/')) {
    return undefined;
  }
  const lines = codes.map((code) => `${style.eol}${indent}${code}`);
  if (comma !== null) {
    // `"en", // English` then a new line: each new item ends in a comma as the old last one did.
    return { start: lineEndAt, end: lineEndAt, text: lines.map((line) => `${line},`).join('') };
  }
  // No comma after the last item: it gets one, and the comment beside it stays beside it.
  const commaEdit = `,${text.slice(lastEnd, lineEndAt)}`;
  return { start: lastEnd, end: lineEndAt, text: `${commaEdit}${lines.join(',')}` };
}

// One item out, with the separator that belongs to it. An item on a line of its own goes with that line (its comma
// and the comment beside it); an item beside others goes with one comma. The last item of a list without a trailing
// comma takes the comma before it, so the list keeps its style.
function removedItem(text: string, source: ts.SourceFile, list: ts.ArrayLiteralExpression, index: number): TextEdit | undefined {
  const element = list.elements[index];
  assert(element !== undefined, 'The removed item is one of the list');
  const start = element.getStart(source);
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const ownLine = text.slice(lineStart, start).trim() === '';
  const nextElement = list.elements[index + 1];
  const previous = list.elements[index - 1];
  const afterEnd = text.slice(element.end);
  const comma = /^[ \t]*,/.exec(afterEnd);
  if (ownLine) {
    const lineEnd = text.indexOf('\n', element.end);
    const rest = lineEnd === -1 ? '' : text.slice(comma === null ? element.end : element.end + comma[0].length, lineEnd);
    // Only blanks or one comment may follow the item on its line; anything else shares the line with it.
    if (lineEnd !== -1 && /^[ \t]*(?:\/\/[^\n]*|\/\*(?:[^*\n]|\*(?!\/))*\*\/[ \t]*)?\r?$/.test(rest)) {
      if (comma === null && previous !== undefined) {
        // The last item without a trailing comma: the comma after the item before it goes too.
        const previousComma = /^[ \t]*,/.exec(text.slice(previous.end));
        if (previousComma === null) {
          return undefined;
        }
        return joinedEdits(text, [
          { start: previous.end, end: previous.end + previousComma[0].length, text: '' },
          { start: lineStart, end: lineEnd + 1, text: '' },
        ]);
      }
      return { start: lineStart, end: lineEnd + 1, text: '' };
    }
  }
  if (nextElement !== undefined) {
    // `"de", "en", "fr"` without "en": the item and the separator up to the next item.
    return { start, end: nextElement.getStart(source), text: '' };
  }
  if (previous !== undefined) {
    // The last item: the separator before it goes, and a trailing comma after it stays.
    return { start: previous.end, end: element.end, text: '' };
  }
  // The only item: the list is left empty, with no comma.
  return { start, end: comma === null ? element.end : element.end + comma[0].length, text: '' };
}

// Two cuts as one edit over the span they cover, the text between them kept.
function joinedEdits(text: string, edits: readonly [TextEdit, TextEdit]): TextEdit {
  const [first, second] = edits;
  assert(first.end <= second.start, 'The cuts are in order and do not overlap');
  return { start: first.start, end: second.end, text: first.text + text.slice(first.end, second.start) + second.text };
}
