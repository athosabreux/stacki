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
// field is. A translated group that is an item of a list keeps its `_key`
// (and `_type`) even when empty, since the list tells its items apart by it. The first language of the site's list is its primary one: a table
// cell, a list row and a reference show that language's value.

import { assert } from '../core/assert';
import { LOCALES } from '../core/i18n/locales';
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
    case 'object': {
      // Only the keys the type names as its languages: any other key of the group (`caption`, `alt`) is not a
      // translation, however much it is spelled like a code.
      const languages = new Set(type.languages.map((language) => language.id));
      for (const [key, inner] of Object.entries(remoteObject(value) ?? {})) {
        if (languages.has(key)) {
          found.set(key, inner);
        }
      }
      return found;
    }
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

/**
 * The languages a field is edited in on a form: its own, and where the site's config lists none (its languages
 * come from code that only runs in the Studio), the ones the document's other translated fields are written in,
 * before any only this field's value holds. Without them an empty field could be written in no language at all,
 * and a field holding one language could never get a second. A group keyed by language has exactly the languages
 * its schema declares, so nothing is added to it.
 */
export function editableLanguages(type: RemoteLocalizedType, value: RemoteValue | undefined, document: readonly RemoteLanguage[]): readonly RemoteLanguage[] {
  const own = localizedLanguages(type, value);
  if (type.storage.shape === 'object' || type.languages.length > 0) {
    return own;
  }
  const listed = new Set(document.map((language) => language.id));
  return [...document, ...own.filter((language) => !listed.has(language.id))];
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
  assert(type.unsettled !== true, 'withLocalizedValue: a field whose kind is not known is never written');
  switch (type.storage.shape) {
    case 'array':
      return withArrayEntry(type.storage, remoteList(value) ?? [], change, newKey);
    case 'object':
      return withObjectKey(type, type.storage, remoteObject(value) ?? {}, change);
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
  const at = shownEntry(items, language);
  if (next === undefined) {
    // Only the entry that was shown goes. A second entry of the same language that holds a value is content
    // nobody has seen here: it is kept, and shows in the first one's place, where the person can read it and
    // remove it too. An entry with no value never shows, so clearing the shown one leaves the language empty.
    const kept = items.filter((_item, index) => index !== at);
    return kept.length === 0 ? undefined : kept;
  }
  if (at !== -1) {
    return items.map((item, index) => (index === at ? { ...remoteObject(item), value: next } : item));
  }
  const typed: RemoteRecord = storage.valueType === undefined ? {} : { _type: storage.valueType };
  const entry: RemoteRecord =
    languageKeyed(storage, items) === 'key' ? { _key: language, ...typed, value: next } : { _key: newKey(), ...typed, language, value: next };
  return [...items, entry];
}

function withObjectKey(
  type: RemoteLocalizedType,
  storage: Extract<RemoteLocalizedType['storage'], { readonly shape: 'object' }>,
  object: RemoteRecord,
  change: { readonly language: string; readonly next: RemoteValue | undefined },
): RemoteValue | undefined {
  const rest = Object.fromEntries(Object.entries(object).filter(([key]) => key !== change.language));
  const written: RemoteRecord = change.next === undefined ? rest : { ...rest, [change.language]: change.next };
  const languages = new Set([...type.languages.map((language) => language.id), change.language]);
  // The stored `_type` stands; a named type that had none yet is given its name, as the Studio writes it.
  const typed: RemoteRecord = storage.typeName === undefined ? written : { _type: storage.typeName, ...written };
  if (Object.keys(written).some((key) => languages.has(key))) {
    return typed;
  }
  // No language holds anything any more. A group that is an item of a list stays in its list, keyed and empty,
  // to be removed there by the person; any other is removed whole, as every emptied field is.
  return typeof written['_key'] === 'string' ? typed : undefined;
}

// The one entry of a language that is shown and written: the first that holds a value, as `localizedValues`
// reads it, else the first of that language at all (a placeholder with no value yet). -1 when it has none.
function shownEntry(items: readonly RemoteValue[], language: string): number {
  const valued = items.findIndex((item) => entryLanguage(item) === language && remoteObject(item)?.['value'] !== undefined);
  return valued !== -1 ? valued : items.findIndex((item) => entryLanguage(item) === language);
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
 * language. Every item must be an entry: one of a single `internationalizedArray…Value` type that names a language
 * (in `language`, or in a version 4 `_key`), or one with no `_type` at all that is nothing but `{ _key, language,
 * value }`, as content written by a script is. Anything else in the list, and the list is a list.
 */
export function localizedListStorage(items: readonly RemoteValue[]): Extract<RemoteLocalizedType['storage'], { readonly shape: 'array' }> | undefined {
  const types = new Set<string>();
  for (const item of items) {
    const object = remoteObject(item);
    if (object === undefined || entryLanguage(item) === undefined) {
      return undefined;
    }
    const type = object['_type'];
    if (typeof type === 'string') {
      if (!LOCALIZED_ENTRY_TYPE.test(type)) {
        return undefined;
      }
      types.add(type);
    } else if (!isBareEntry(object)) {
      return undefined;
    }
  }
  if (items.length === 0 || types.size > 1) {
    return undefined;
  }
  const [valueType] = types;
  const languageIn = items.some((item) => typeof remoteObject(item)?.['language'] === 'string') ? 'field' : 'key';
  return { shape: 'array', ...(valueType === undefined ? {} : { valueType }), languageIn };
}

// An entry with no type to go by: a `language`, a `value`, at most a `_key`, and nothing else. A `_key` alone
// is not believed to be a language without the plugin's type beside it.
function isBareEntry(object: RemoteRecord): boolean {
  if (typeof object['language'] !== 'string' || object['value'] === undefined) {
    return false;
  }
  return Object.keys(object).every((key) => key === '_key' || key === 'language' || key === 'value');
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
 * Two-letter codes that are words, units or parts far more often than languages when a site has not said which
 * languages it is written in: `to` (Tongan), `as` (Assamese), `id` (Indonesian), `no` (Norwegian), `km` (Khmer),
 * `mi` (Māori), `hr` (Croatian), `tl` and `tr` (Filipino and Turkish, and a box's top corners). A key spelled so
 * is a language only where its field's own title names the language. The price is that a site listing no languages
 * and titling none of its keys is not read as translated in Italian, Norwegian, Croatian or Turkish (`{ en, it }`):
 * showing a group as the group it is stored as loses nothing, while showing a link as two languages is wrong.
 */
const AMBIGUOUS_CODES: ReadonlySet<string> = new Set([
  // Words: English ones, and `in`, which the platform still reads as Indonesian.
  ...['am', 'an', 'as', 'be', 'he', 'hi', 'id', 'in', 'is', 'it', 'la', 'my', 'no', 'or', 'se', 'so', 'to'],
  // Units and abbreviations: kilometres and miles, hours and minutes, top-left and top-right.
  ...['ha', 'hr', 'kg', 'km', 'lb', 'mg', 'mi', 'ml', 'mn', 'ms', 'st', 'tl', 'tr'],
]);

/** One key of a group that may be a translated value: its name, and the title its schema gives it, if it gives one. */
export interface LanguageKey {
  readonly name: string;
  readonly title: string | undefined;
}

/**
 * The languages a group's keys name, when the group is a translated value and not a group of fields. One key
 * alone is never a translation, and neither is a group with a key that is anything else.
 *
 * A site that lists its languages is taken at its word: the group is a translation only when every key is one of
 * them, whatever its values are, and no other key is ever guessed to be a language.
 *
 * A site that lists none is guessed at with care, since `{ to, as }` is a link and `{ km, mi }` a distance: every
 * key must be a two-letter language the platform knows (with at most a script or a region), the values must be
 * words (`holds: 'words'`: text, rich text, a group of them), and a key whose schema titles it must be titled as
 * that language ("Deutsch", "German", "DE"). An untitled key that is also a common word or unit is not believed.
 */
export function localizedObjectLanguages(
  keys: readonly LanguageKey[],
  configured: readonly RemoteLanguage[],
  holds: 'words' | 'other',
): readonly RemoteLanguage[] | undefined {
  const names = keys.map((key) => key.name);
  if (names.length < 2 || new Set(names).size !== names.length) {
    return undefined;
  }
  if (configured.length > 0) {
    const known = new Set(configured.map((language) => language.id));
    // The site's order, primary first, and nothing the group does not hold.
    return names.every((name) => known.has(name)) ? configured.filter((language) => names.includes(language.id)) : undefined;
  }
  if (holds !== 'words' || !keys.every((key) => plausibleLanguage(key, names))) {
    return undefined;
  }
  return names.map((id) => ({ id, title: '' }));
}

// Whether a key of a site that lists no languages is one: by its title where its schema gives one, else by its code.
function plausibleLanguage(key: LanguageKey, names: readonly string[]): boolean {
  if (!looksLikeLanguage(key.name)) {
    return false;
  }
  if (key.title === undefined || key.title.trim() === '') {
    return !AMBIGUOUS_CODES.has(key.name);
  }
  return titleNamesLanguage(key.title, key.name, names);
}

// "Deutsch", "German", "DE", "Text (Deutsch)", and beside a `de` key "Englisch": the title is the code, or holds
// the language's name as some language a person editing the schema would write it in: English, the language
// itself, the languages of the keys beside it (a German site titles `en` "Englisch"), or a language Stacki's own
// interface is shown in.
function titleNamesLanguage(title: string, code: string, beside: readonly string[]): boolean {
  const said = title.trim().toLowerCase();
  const tag = code.replace(/_/g, '-');
  if (said === code.toLowerCase() || said === tag.toLowerCase()) {
    return true;
  }
  const primary = LANGUAGE_TAG.exec(code)?.[1] ?? code;
  const writers = new Set(['en', ...beside.map((name) => name.replace(/_/g, '-')), ...LOCALES]);
  for (const writer of writers) {
    for (const named of [tag, primary]) {
      const name = languageNames(writer, 'none')?.of(named)?.toLowerCase();
      // A name of a letter or two would be found inside any word.
      if (name !== undefined && name.length >= NAME_CHARS_MIN && said.includes(name)) {
        return true;
      }
    }
  }
  return false;
}

const NAME_CHARS_MIN = 3;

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
