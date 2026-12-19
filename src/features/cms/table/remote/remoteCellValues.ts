// A connected CMS's values (Sanity, Payload) and an Astro entry's as the view compares them (view/viewValues.ts): a
// choice by its value, a reference by its document's title, a list of words or references as its items, rich text as
// its words, a date as calendar text. A row not read yet answers from the list's summary where the summary carries
// the field (`cells`), and is "not read" otherwise.
import type { RemoteCell, RemoteReferenceOption } from '../../../../../shared/properties/cmsRemote';
import { plainTypeOf, primaryView } from '../../../../../shared/properties/cmsLocalized';
import { remoteList, remoteObject, type RemoteType, type RemoteValue } from '../../../../../shared/properties/cmsRemoteSchema';
import { plainText } from '../CellParts';
import type { ChoiceOption } from '../tableTypes';
import { EMPTY_VALUE, type CellValue, type ValueKind } from '../view/viewValues';
import { remoteText } from './remoteCells';

export function remoteKind(given: RemoteType): ValueKind {
  // Compared as its primary language is: translated text sorts and filters as text.
  const type = plainTypeOf(given);
  switch (type.kind) {
    case 'string':
      return type.options.length > 0 ? 'choice' : 'text';
    case 'text':
    case 'url':
    case 'email':
    case 'slug':
    case 'richText':
      return 'text';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'date':
    case 'datetime':
      return 'date';
    case 'reference':
    case 'array':
      return 'list';
    case 'geopoint':
    case 'object':
    case 'image':
    case 'file':
      return 'other';
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

/** The values a filter offers for a column: a choice field's choices, a reference's documents by title. */
export function remoteFilterOptions(given: RemoteType, references: (to: readonly string[]) => readonly RemoteReferenceOption[]): readonly ChoiceOption[] {
  const type = plainTypeOf(given);
  if (type.kind === 'string') {
    return type.options.map((option) => ({ value: option.value, label: option.title }));
  }
  const to = referenceTypes(type);
  if (to.length > 0) {
    // Compared by title, since that is what a reference shows and what a person types.
    return references(to).map((option) => ({ value: option.title, label: option.title }));
  }
  if (type.kind === 'array') {
    const strings = type.of.find((member) => member.kind === 'string');
    return strings?.kind === 'string' ? strings.options.map((option) => ({ value: option.value, label: option.title })) : [];
  }
  return [];
}

export function remoteCellValue(
  given: RemoteType,
  stored: RemoteValue | undefined,
  references: (to: readonly string[]) => readonly RemoteReferenceOption[],
): CellValue {
  // A translated field is compared by its primary language's value.
  const { type, value } = primaryView(given, stored);
  if (value === undefined) {
    return EMPTY_VALUE;
  }
  switch (type.kind) {
    case 'number':
      return typeof value === 'number' ? { kind: 'number', number: value } : EMPTY_VALUE;
    case 'boolean':
      return { kind: 'boolean', value: value === true };
    case 'reference': {
      const title = referenceTitle(value, type.to, references);
      return { kind: 'list', items: title === '' ? [] : [title] };
    }
    case 'array': {
      const to = referenceTypes(type);
      const list = remoteList(value) ?? [];
      const items = list.map((entry) => (to.length > 0 ? referenceTitle(entry, to, references) : typeof entry === 'object' ? '' : String(entry)));
      return { kind: 'list', items: items.filter((item) => item !== '') };
    }
    case 'richText':
      return { kind: 'text', text: richWords(value) };
    case 'geopoint':
    case 'object':
    case 'image':
    case 'file':
      return { kind: 'list', items: ['•'] };
    case 'string':
    case 'text':
    case 'url':
    case 'email':
    case 'slug':
    case 'date':
    case 'datetime': {
      const text = remoteText(type, value) ?? '';
      return { kind: 'text', text: /<[a-z][^>]*>/i.test(text) ? plainText(text).replace(/\s+/g, ' ').trim() : text };
    }
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

/** A list summary's short value for a column, for a row not read yet. */
export function summaryCellValue(type: RemoteType, cell: RemoteCell | undefined): CellValue | undefined {
  if (cell === undefined) {
    return undefined;
  }
  if (typeof cell === 'number') {
    return { kind: 'number', number: cell };
  }
  if (typeof cell === 'boolean') {
    return { kind: 'boolean', value: cell };
  }
  // A summary's text of a list or a reference is a display line, not its items: it is not enough to compare by.
  return remoteKind(type) === 'list' ? undefined : { kind: 'text', text: cell };
}

function referenceTypes(given: RemoteType): readonly string[] {
  const type = plainTypeOf(given);
  if (type.kind === 'reference') {
    return type.to;
  }
  return type.kind === 'array' ? type.of.flatMap((member) => (member.kind === 'reference' ? member.to : [])) : [];
}

function referenceTitle(value: RemoteValue, to: readonly string[], references: (to: readonly string[]) => readonly RemoteReferenceOption[]): string {
  const id = remoteObject(value)?.['_ref'];
  if (typeof id !== 'string') {
    return '';
  }
  return references(to).find((option) => option.id === id)?.title ?? id;
}

// Every `text` in a rich text tree, in order: a filter or a search looks through all of it. Each node is visited
// once, from a stack, so neither its depth nor its size matters.
function richWords(value: RemoteValue): string {
  const words: string[] = [];
  const stack: RemoteValue[] = [value];
  while (stack.length > 0) {
    const node = stack.pop();
    const list = remoteList(node);
    const object = remoteObject(node);
    if (list !== undefined) {
      for (let index = list.length - 1; index >= 0; index--) {
        const entry = list[index];
        if (entry !== undefined) {
          stack.push(entry);
        }
      }
    } else if (object !== undefined) {
      const text = object['text'];
      if (typeof text === 'string') {
        words.push(text);
      }
      const children = object['children'] ?? object['root'];
      if (children !== undefined) {
        stack.push(children);
      }
    }
  }
  return words.join(' ');
}
