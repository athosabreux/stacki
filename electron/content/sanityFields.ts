// One Sanity document's fields for the panel: the schema's fields in its order,
// each with the document's value, then any field the document holds that the
// schema does not name. A field's type comes from the schema where the code
// settles it (sanitySchema.ts) and from its value where it does not.
//
// A translated field is told from its value too (cmsLocalized.ts): a list
// whose every item is one of the translation plugin's entries, or a group
// whose keys are nothing but languages holding one kind of value. Anything
// short of that, such as a list that mixes entries with other items, stays
// the plain list or group it is.

import { assert } from '../../shared/core/assert';
import type { RemoteDocumentField } from '../../shared/properties/cmsRemote';
import { entryLanguage, localizedListStorage, localizedObjectLanguages, localizedValues } from '../../shared/properties/cmsLocalized';
import {
  isLanguageId,
  parseRemoteValue,
  remoteList,
  remoteObject,
  type RemoteLanguage,
  type RemoteLocalizedType,
  type RemotePlainType,
  type RemoteScalarKind,
  type RemoteSchemaField,
  type RemoteType,
  type RemoteValue,
} from '../../shared/properties/cmsRemoteSchema';
import type { SanityDocumentSchema } from './sanitySchema';

const ORDER_RANK = 'orderRank';
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

export function documentFields(document: object, schema: SanityDocumentSchema | undefined): RemoteDocumentField[] {
  // `orderRank` is the orderable plugin's sort key, written by dragging rows;
  // the Studio never shows it, whatever a schema says or does not say.
  const values = new Map<string, unknown>(Object.entries(document).filter(([key]) => key !== ORDER_RANK));
  const named = new Set(schema?.fields.map((field) => field.name) ?? []);
  const languages = schema?.languages ?? [];
  const declared = (schema?.fields ?? [])
    .filter((field) => field.name !== ORDER_RANK)
    .map(({ groups, ...field }): RemoteDocumentField => {
      const value = parseRemoteValue(values.get(field.name));
      const type = field.type === undefined ? inferType(value, languages) : settledTranslation(field.type, value);
      return { ...field, type, value, ...(groups.length === 0 ? {} : { groups }) };
    });
  const extra = [...values.keys()]
    .filter((key) => FIELD_NAME.test(key) && !named.has(key) && !schema?.hidden.has(key))
    .map((name): RemoteDocumentField => {
      const value = parseRemoteValue(values.get(name));
      return {
        name,
        title: '',
        description: '',
        required: false,
        rules: [],
        type: inferType(value, languages),
        value,
      };
    });
  const fields = [...declared, ...extra];
  assert(
    fields.every((field) => !field.name.startsWith('_')),
    'System keys are not fields',
  );
  return fields;
}

// A translated field whose inner type the code left open takes it from the first language that holds a value.
function settledTranslation(type: RemoteType, value: RemoteValue | undefined): RemoteType {
  if (type.kind !== 'localized' || type.unsettled !== true) {
    return type;
  }
  const first = [...localizedValues(type, value).values()][0];
  if (first === undefined) {
    // Nothing to read it from: it stays open, and the panel shows it without an editor.
    return type;
  }
  return { kind: 'localized', storage: type.storage, languages: type.languages, of: untranslated(inferType(first, [])) };
}

/** A type still to be read, from every value found in its place, and where it goes. */
interface Inferring {
  readonly values: readonly (RemoteValue | undefined)[];
  readonly place: (type: RemoteType) => void;
}

// What a type's place holds until it is read.
const UNREAD: RemotePlainType = { kind: 'string', options: [] };

/**
 * A type for a value no schema describes, read from the value's own shape,
 * however deeply it nests. A list's items of one kind are read together, so a
 * page's blocks offer every field and every child block any one of them holds.
 */
export function inferType(value: RemoteValue | undefined, languages: readonly RemoteLanguage[] = []): RemoteType {
  let result: RemoteType = UNREAD;
  const pending: Inferring[] = [{ values: [value], place: (type) => (result = type) }];
  // Each node of the value is queued once, so the value's own size bounds the queue.
  for (let at = 0; at < pending.length; at++) {
    const next = pending[at];
    assert(next !== undefined, 'A queued value is in bounds');
    next.place(shapeOfValues(next.values, { pending, languages }));
  }
  return result;
}

/** What reading a value's shape carries along: the places still to read, and the site's languages. */
interface Reading {
  readonly pending: Inferring[];
  readonly languages: readonly RemoteLanguage[];
}

// The type of one place, by the first value found there; the types inside it are queued.
function shapeOfValues(values: readonly (RemoteValue | undefined)[], reading: Reading): RemoteType {
  const { pending } = reading;
  const value = values.find((each) => each !== undefined);
  if (typeof value === 'boolean') {
    return { kind: 'boolean', options: [] };
  }
  if (typeof value === 'number') {
    return { kind: 'number', options: [] };
  }
  if (typeof value === 'string' || value === undefined) {
    return { kind: textKind(value ?? ''), options: [] };
  }
  if (remoteList(value) !== undefined) {
    const items: RemoteValue[] = [];
    for (const each of values) {
      for (const item of remoteList(each) ?? []) {
        items.push(item);
      }
    }
    return translatedList(items, reading) ?? listType(items, pending);
  }
  const objects = values.flatMap((each) => {
    const object = remoteObject(each);
    return object === undefined ? [] : [object];
  });
  return objectType(objects, reading);
}

/** A translated type while what one language holds is still being read. */
type OpenTranslated = Omit<RemoteLocalizedType, 'of'> & { of: RemotePlainType };

// A list of the translation plugin's entries, one a language: the languages the site lists, then any the list adds.
function translatedList(items: readonly RemoteValue[], reading: Reading): RemoteType | undefined {
  const storage = localizedListStorage(items);
  if (storage === undefined) {
    return undefined;
  }
  const found = items.map(entryLanguage).filter((id): id is string => id !== undefined);
  const type: OpenTranslated = { kind: 'localized', storage, languages: languagesWith(reading.languages, found), of: UNREAD };
  reading.pending.push({ values: items.map((item) => remoteObject(item)?.['value']), place: (of) => (type.of = untranslated(of)) });
  return type;
}

// A group whose keys are nothing but languages, each holding the same kind of value.
function translatedGroup(objects: readonly RemoteRecord[], typeName: string | undefined, reading: Reading): RemoteType | undefined {
  const names = [...new Set(objects.flatMap((object) => Object.keys(object).filter((key) => !key.startsWith('_'))))];
  const values = objects.flatMap((object) => names.flatMap((name) => (object[name] === undefined ? [] : [object[name]])));
  const kinds = new Set(values.map(valueKind));
  const [kind] = kinds;
  if (kind === undefined || kinds.size !== 1 || !names.every(isLanguageId)) {
    return undefined;
  }
  // Numbers and switches under short keys are units or parts, not languages, unless the site lists the keys as its own.
  // A value carries no titles, so its keys are judged by their codes alone.
  const keys = names.map((name) => ({ name, title: undefined }));
  const languages = localizedObjectLanguages(keys, reading.languages, kind === 'number' || kind === 'boolean' ? 'other' : 'words');
  if (languages === undefined) {
    return undefined;
  }
  const type: OpenTranslated = { kind: 'localized', storage: { shape: 'object', ...(typeName === undefined ? {} : { typeName }) }, languages, of: UNREAD };
  reading.pending.push({ values, place: (of) => (type.of = untranslated(of)) });
  return type;
}

// One language's value is never per language again; a value that reads so is shown as the text it is not, never edited as nested translations.
function untranslated(type: RemoteType): RemotePlainType {
  return type.kind === 'localized' ? UNREAD : type;
}

function languagesWith(configured: readonly RemoteLanguage[], found: readonly string[]): RemoteLanguage[] {
  const known = new Set(configured.map((language) => language.id));
  const extra = [...new Set(found)].filter((id) => !known.has(id)).map((id) => ({ id, title: '' }));
  return [...configured, ...extra];
}

function listType(items: readonly RemoteValue[], pending: Inferring[]): RemoteType {
  if (items.length > 0 && items.every((item) => typeOfItem(item) === 'block')) {
    return { kind: 'richText' };
  }
  const kinds = new Map<string, RemoteValue[]>();
  for (const item of items) {
    const key = shapeKey(item);
    const group = kinds.get(key);
    if (group === undefined) {
      kinds.set(key, [item]);
    } else {
      group.push(item);
    }
  }
  const of: RemoteType[] = [];
  for (const [index, group] of [...kinds.values()].entries()) {
    of.push(UNREAD);
    pending.push({ values: group, place: (type) => (of[index] = type) });
  }
  return { kind: 'array', of: of.length > 0 ? of : [UNREAD] };
}

type RemoteRecord = { readonly [key: string]: RemoteValue };

function objectType(objects: readonly RemoteRecord[], reading: Reading): RemoteType {
  const { pending } = reading;
  const typeName = objects[0]?.['_type'];
  switch (typeof typeName === 'string' ? typeName : '') {
    case 'slug':
      return { kind: 'slug', options: [] };
    case 'reference':
      return { kind: 'reference', to: [] };
    case 'geopoint':
      return { kind: 'geopoint' };
    case 'file':
      return { kind: 'file' };
    case 'image':
      return { kind: 'image', fields: fieldsInferred(objects, ['asset', 'crop', 'hotspot'], pending) };
    default: {
      const translated = translatedGroup(objects, typeof typeName === 'string' ? typeName : undefined, reading);
      if (translated !== undefined) {
        return translated;
      }
      const name = typeof typeName === 'string' ? typeName : 'object';
      // A `_type` names the item's type, which its row shows; the schema's title is not in the content.
      const named = name === 'object' ? {} : { typeTitle: '' };
      return { kind: 'object', name, fields: fieldsInferred(objects, [], pending), ...named };
    }
  }
}

// Every key any of the objects holds, in the order first met.
function fieldsInferred(objects: readonly RemoteRecord[], skipped: readonly string[], pending: Inferring[]): RemoteSchemaField[] {
  const found = new Map<string, RemoteValue[]>();
  for (const object of objects) {
    for (const [key, entry] of Object.entries(object)) {
      if (!FIELD_NAME.test(key) || skipped.includes(key)) {
        continue;
      }
      const values = found.get(key);
      if (values === undefined) {
        found.set(key, [entry]);
      } else {
        values.push(entry);
      }
    }
  }
  return [...found].map(([name, values]) => {
    const field: Omit<RemoteSchemaField, 'type'> & { type: RemoteType } = { name, title: '', description: '', required: false, rules: [], type: UNREAD };
    pending.push({ values, place: (type) => (field.type = type) });
    return field;
  });
}

function textKind(value: string): RemoteScalarKind {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return 'date';
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
    return 'datetime';
  }
  if (/^https?:\/\/\S+$/.test(value)) {
    return 'url';
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return 'email';
  }
  return value.includes('\n') || value.length > 120 ? 'text' : 'string';
}

// What kind of value a language holds, coarsely: a short line and a long text are both text.
function valueKind(value: RemoteValue): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return typeof value;
  }
  return shapeKey(value);
}

function typeOfItem(item: RemoteValue): string | undefined {
  const type = remoteObject(item)?.['_type'];
  return typeof type === 'string' ? type : undefined;
}

// What tells a list's items apart: objects by their `_type`, anything else by the kind it reads as.
function shapeKey(item: RemoteValue): string {
  if (typeof item === 'boolean' || typeof item === 'number') {
    return typeof item;
  }
  if (typeof item === 'string') {
    return textKind(item);
  }
  if (remoteList(item) !== undefined) {
    return 'list';
  }
  const type = typeOfItem(item) ?? 'object';
  return ['slug', 'reference', 'geopoint', 'file', 'image'].includes(type) ? type : `object ${type}`;
}

/** Every asset a value points at (`image-…`, `file-…` refs), for their addresses. */
export function assetRefs(value: RemoteValue | undefined): string[] {
  const out = new Set<string>();
  const queue: RemoteValue[] = value === undefined ? [] : [value];
  // Each node of the value is queued once.
  for (let at = 0; at < queue.length; at++) {
    const next = queue[at];
    const object = remoteObject(next);
    if (object !== undefined || remoteList(next) !== undefined) {
      for (const child of remoteList(next) ?? Object.values(object ?? {})) {
        queue.push(child);
      }
      const reference = object?.['_ref'];
      if (typeof reference === 'string' && /^(image|file)-[\w-]+$/.test(reference)) {
        out.add(reference);
      }
    }
  }
  return [...out];
}
