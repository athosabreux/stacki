// Translated ("localized") CMS fields: a value written once per language, as
// Webflow shows a localized field. Two stored shapes are read and written back
// as they were found (RemoteLocalizedStorage, cmsRemoteSchema.ts):
//
//   array    sanity-plugin-internationalized-array's list, one entry a language:
//            `[{ _key, _type: "internationalizedArrayStringValue", language: "de", value }]`.
//            Up to version 4 the plugin kept the language in `_key` and had no
//            `language`; an entry is read either way, and a new one is written
//            the way the entries beside it are.
//   object   one key a language: `{ de: "…", en: "…" }`.
//
// A language with no entry is simply empty. Writing one adds its entry and
// leaves every other entry as it was, key for key; emptying one removes its
// entry, and a field with no entry left is removed whole, as every emptied
// field is. The first language of the site's list is its primary one: a table
// cell, a list row and a reference show that language's value.

import { assert } from '../core/assert';
import {
  isLanguageId,
  remoteList,
  remoteObject,
  type RemoteLanguage,
  type RemoteLocalizedType,
  type RemotePlainType,
  type RemoteType,
  type RemoteValue,
} from './cmsRemoteSchema';

type RemoteRecord = { readonly [key: string]: RemoteValue };

/** The entries of sanity-plugin-internationalized-array are of a type named this way (`internationalizedArrayStringValue`). */
export const LOCALIZED_ENTRY_TYPE = /^internationalizedArray[A-Z][A-Za-z0-9]*Value$/;

/** Each language's value, by language code, in the order stored. An entry that names no language is not a translation. */
export function localizedValues(type: RemoteLocalizedType, value: RemoteValue | undefined): ReadonlyMap<string, RemoteValue> {
  const found = new Map<string, RemoteValue>();
  switch (type.storage.shape) {
    case 'array':
      for (const item of remoteList(value) ?? []) {
        const language = entryLanguage(item);
        const inner = remoteObject(item)?.['value'];
        // The first entry of a language is the one the Studio shows; a second is left alone, never read.
        if (language !== undefined && inner !== undefined && !found.has(language)) {
          found.set(language, inner);
        }
      }
      return found;
    case 'object':
      for (const [key, inner] of Object.entries(remoteObject(value) ?? {})) {
        if (isLanguageId(key)) {
          found.set(key, inner);
        }
      }
      return found;
    default: {
      const exhaustive: never = type.storage;
      return exhaustive;
    }
  }
}

/** The languages a field is edited in: the site's own, in its order, then any other the value holds. */
export function localizedLanguages(type: RemoteLocalizedType, value: RemoteValue | undefined): readonly RemoteLanguage[] {
  const known = new Set(type.languages.map((language) => language.id));
  const extra = [...localizedValues(type, value).keys()].filter((id) => !known.has(id)).map((id) => ({ id, title: '' }));
  return [...type.languages, ...extra];
}

/** The primary language's value; where it has none, the first language that has one. */
export function localizedPrimary(type: RemoteLocalizedType, value: RemoteValue | undefined): RemoteValue | undefined {
  const values = localizedValues(type, value);
  for (const language of localizedLanguages(type, value)) {
    const found = values.get(language.id);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/**
 * A field's type and value as one line shows them: of a translated field the primary language's, of any other its
 * own. What a table cell, a list row and a filter read, so each treats a translated text as the text it is.
 */
export function primaryView(type: RemoteType, value: RemoteValue | undefined): { readonly type: RemotePlainType; readonly value: RemoteValue | undefined } {
  return type.kind === 'localized' ? { type: type.of, value: localizedPrimary(type, value) } : { type, value };
}

/** What a field holds in one language: a translated field's inner type, any other field's own. */
export function plainTypeOf(type: RemoteType): RemotePlainType {
  return type.kind === 'localized' ? type.of : type;
}

/**
 * Every language the translated fields of a document are written in, however deep they sit: the site's own first,
 * in its order, then any other a top-level value holds. Empty when the document has no translated field.
 */
export function documentLanguages(fields: readonly { readonly type: RemoteType; readonly value: RemoteValue | undefined }[]): readonly RemoteLanguage[] {
  const found = new Map<string, RemoteLanguage>();
  const add = (language: RemoteLanguage) => {
    const known = found.get(language.id);
    // A title wins over none, whichever field gave it.
    if (known === undefined || (known.title === '' && language.title !== '')) {
      found.set(language.id, language);
    }
  };
  const seen = new Set<RemoteType>();
  const pending: RemoteType[] = fields.map((field) => field.type);
  // A type may hold itself; each is looked at once, so the schema's own size bounds the walk.
  for (let at = 0; at < pending.length; at++) {
    const type = pending[at];
    assert(type !== undefined, 'A queued type is in bounds');
    if (seen.has(type)) {
      continue;
    }
    seen.add(type);
    switch (type.kind) {
      case 'localized':
        type.languages.forEach(add);
        pending.push(type.of);
        break;
      case 'array':
        pending.push(...type.of);
        break;
      case 'object':
      case 'image':
        pending.push(...type.fields.map((field) => field.type));
        break;
      case 'string':
      case 'text':
      case 'url':
      case 'email':
      case 'number':
      case 'boolean':
      case 'date':
      case 'datetime':
      case 'slug':
      case 'geopoint':
      case 'file':
      case 'reference':
      case 'richText':
        break;
      default: {
        const exhaustive: never = type;
        return exhaustive;
      }
    }
  }
  for (const field of fields) {
    if (field.type.kind === 'localized') {
      localizedLanguages(field.type, field.value).forEach(add);
    }
  }
  return [...found.values()];
}

/**
 * The field's whole value with `language` set to `next`, or without it when `next` is undefined: the value to write.
 * Undefined when no language holds anything any more. `newKey` makes the `_key` of an entry the list did not have.
 */
export function withLocalizedValue(
  type: RemoteLocalizedType,
  value: RemoteValue | undefined,
  change: { readonly language: string; readonly next: RemoteValue | undefined },
  newKey: () => string,
): RemoteValue | undefined {
  assert(isLanguageId(change.language), 'withLocalizedValue: a translation is written under a language code');
  switch (type.storage.shape) {
    case 'array':
      return withArrayEntry(type.storage, remoteList(value) ?? [], change, newKey);
    case 'object':
      return withObjectKey(type.storage, remoteObject(value) ?? {}, change);
    default: {
      const exhaustive: never = type.storage;
      return exhaustive;
    }
  }
}

function withArrayEntry(
  storage: Extract<RemoteLocalizedType['storage'], { readonly shape: 'array' }>,
  items: readonly RemoteValue[],
  change: { readonly language: string; readonly next: RemoteValue | undefined },
  newKey: () => string,
): RemoteValue | undefined {
  const { language, next } = change;
  const at = items.findIndex((item) => entryLanguage(item) === language);
  if (next === undefined) {
    // Every entry of the language goes, a stray second one included, so the language reads as empty afterwards.
    const kept = items.filter((item) => entryLanguage(item) !== language);
    return kept.length === 0 ? undefined : kept;
  }
  if (at !== -1) {
    return items.map((item, index) => (index === at ? { ...remoteObject(item), value: next } : item));
  }
  const entry: RemoteRecord =
    languageKeyed(storage, items) === 'key'
      ? { _key: language, _type: storage.valueType, value: next }
      : { _key: newKey(), _type: storage.valueType, language, value: next };
  return [...items, entry];
}

function withObjectKey(
  storage: Extract<RemoteLocalizedType['storage'], { readonly shape: 'object' }>,
  object: RemoteRecord,
  change: { readonly language: string; readonly next: RemoteValue | undefined },
): RemoteValue | undefined {
  const rest = Object.fromEntries(Object.entries(object).filter(([key]) => key !== change.language));
  const written: RemoteRecord = change.next === undefined ? rest : { ...rest, [change.language]: change.next };
  if (!Object.keys(written).some(isLanguageId)) {
    return undefined;
  }
  // The stored `_type` stands; a named type that had none yet is given its name, as the Studio writes it.
  return storage.typeName === undefined ? written : { _type: storage.typeName, ...written };
}

// Where a new entry names its language: as the entries beside it do, and in an empty list as the site's plugin does.
function languageKeyed(storage: Extract<RemoteLocalizedType['storage'], { readonly shape: 'array' }>, items: readonly RemoteValue[]): 'field' | 'key' {
  const entries = items.flatMap((item) => {
    const object = remoteObject(item);
    return object === undefined ? [] : [object];
  });
  if (entries.length === 0) {
    return storage.languageIn;
  }
  return entries.some((entry) => typeof entry['language'] === 'string') ? 'field' : 'key';
}

/** The language a stored list entry is written in: its `language`, or its `_key` where it has none (the plugin up to version 4). */
export function entryLanguage(item: RemoteValue | undefined): string | undefined {
  const object = remoteObject(item);
  if (object === undefined) {
    return undefined;
  }
  const language = object['language'];
  if (typeof language === 'string') {
    return isLanguageId(language) ? language : undefined;
  }
  const key = object['_key'];
  return typeof key === 'string' && isLanguageId(key) ? key : undefined;
}

/**
 * A stored list read as translations with no schema to say so: its entry type, and where its entries name their
 * language. Undefined unless every item is an entry of one `internationalizedArray…Value` type that names a language.
 */
export function localizedListStorage(items: readonly RemoteValue[]): Extract<RemoteLocalizedType['storage'], { readonly shape: 'array' }> | undefined {
  const first = remoteObject(items[0])?.['_type'];
  if (typeof first !== 'string' || !LOCALIZED_ENTRY_TYPE.test(first)) {
    return undefined;
  }
  for (const item of items) {
    if (remoteObject(item)?.['_type'] !== first || entryLanguage(item) === undefined) {
      return undefined;
    }
  }
  const languageIn = items.some((item) => typeof remoteObject(item)?.['language'] === 'string') ? 'field' : 'key';
  return { shape: 'array', valueType: first, languageIn };
}

// A code written like a language tag: two letters, then at most a script or a region (`de`, `de-CH`, `pt_BR`, `zh-Hans`).
const LANGUAGE_TAG = /^([a-z]{2})(?:[-_](?:[A-Za-z]{2}|[A-Za-z]{4}))?$/;

/**
 * Whether a name reads as a language code without being told the site's languages: a two-letter language the
 * platform knows, with at most a script or a region. Three-letter codes are left out on purpose, since `lat`,
 * `lng`, `min`, `max` and `url` are field names far more often than languages.
 */
export function looksLikeLanguage(name: string): boolean {
  const primary = LANGUAGE_TAG.exec(name)?.[1];
  if (primary === undefined) {
    return false;
  }
  return languageNames('en', 'none')?.of(primary) !== undefined;
}

/**
 * The languages a group's keys name, when the group is a translated value and not a group of fields: every key is
 * one of the site's languages, or every key reads as a language code. One key alone is never enough (`id`, `no` and
 * `to` are words too), and neither is a key that is anything else.
 *
 * Keys that only read as language codes are believed for words alone (`holds: 'words'`: text, rich text, a group
 * of them): two-letter codes are units as often as languages (`km` and `mi`, `hr` and `mn`), and a distance or a
 * duration is numbers, never words. Keys the site itself lists as its languages need no such caution.
 */
export function localizedObjectLanguages(
  names: readonly string[],
  configured: readonly RemoteLanguage[],
  holds: 'words' | 'other',
): readonly RemoteLanguage[] | undefined {
  if (names.length < 2 || new Set(names).size !== names.length) {
    return undefined;
  }
  const known = new Map(configured.map((language) => [language.id, language]));
  if (names.every((name) => known.has(name))) {
    // The site's order, primary first, then nothing the group does not hold.
    return [...configured.filter((language) => names.includes(language.id))];
  }
  if (holds !== 'words' || !names.every(looksLikeLanguage)) {
    return undefined;
  }
  return names.map((id) => known.get(id) ?? { id, title: '' });
}

/**
 * A language's name for a label: the site's own title for it, else the platform's name for the code in the language
 * on screen ("Deutsch", "Englisch"), else the code itself.
 */
export function languageTitle(language: RemoteLanguage, locale: string): string {
  if (language.title !== '') {
    return language.title;
  }
  const named = languageNames(locale, 'none')?.of(language.id.replace(/_/g, '-'));
  if (named === undefined || named === '') {
    return language.id;
  }
  // Some languages write their names in lower case ("allemand"); a label starts with a capital.
  return named.charAt(0).toLocaleUpperCase(locale) + named.slice(1);
}

// The platform's language names in `locale`. A code or a locale it refuses to read has no names.
function languageNames(locale: string, fallback: 'none' | 'code'): { readonly of: (code: string) => string | undefined } | undefined {
  let names: Intl.DisplayNames;
  try {
    names = new Intl.DisplayNames([locale], { type: 'language', fallback });
  } catch {
    return undefined;
  }
  return {
    of: (code) => {
      try {
        return names.of(code);
      } catch {
        return undefined;
      }
    },
  };
}
