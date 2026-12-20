// Goal: a translated CMS field is read and written back in the shape it is stored in — the translation plugin's
// list (its entries naming their language in `language`, or in `_key` as the plugin did up to version 4) and a
// group keyed by language — without disturbing any language that was not edited, and nothing that only looks
// like a translation is taken for one.
// Method: each stored shape is read into its languages; one language is then written, emptied and added, and
// the whole value is compared with what the CMS should hold. Lists and groups that are almost translations
// (mixed entries, one key, a key that is no language) are refused. The type itself is parsed across the wire,
// with each invalid form.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  documentLanguages,
  editableLanguages,
  entryLanguage,
  languageTitle,
  localizedLanguages,
  localizedListStorage,
  localizedObjectLanguages,
  localizedPrimary,
  localizedValues,
  looksLikeLanguage,
  plainTypeOf,
  primaryView,
  withLocalizedValue,
} from '#dist/shared/properties/cmsLocalized.js';
import {
  parseRemoteType,
  type RemoteLocalizedType,
  type RemoteSchemaField,
  type RemoteType,
  type RemoteValue,
} from '#dist/shared/properties/cmsRemoteSchema.js';
import { parseRemoteDocument } from '#dist/shared/properties/cmsRemote.js';
import { wireRemoteDocument } from '#dist/shared/properties/cmsRemoteTypeWire.js';

const LANGUAGES = [
  { id: 'de', title: 'Deutsch' },
  { id: 'en', title: 'English' },
];
const VALUE_TYPE = 'internationalizedArrayStringValue';
const text = { kind: 'string', options: [] } as const;
const list = (languageIn: 'field' | 'key' = 'field'): RemoteLocalizedType => ({
  kind: 'localized',
  storage: { shape: 'array', valueType: VALUE_TYPE, languageIn },
  languages: LANGUAGES,
  of: text,
});
const group = (typeName?: string): RemoteLocalizedType => ({
  kind: 'localized',
  storage: { shape: 'object', ...(typeName === undefined ? {} : { typeName }) },
  languages: LANGUAGES,
  of: text,
});
const entry = (key: string, language: string, value: RemoteValue) => ({ _key: key, _type: VALUE_TYPE, language, value });
const newKey = () => 'fresh';
const write = (type: RemoteLocalizedType, value: RemoteValue | undefined, language: string, next: RemoteValue | undefined) =>
  withLocalizedValue(type, value, { language, next }, newKey);

test('the plugin’s list reads one value a language, by `language` or by a version 4 `_key`', () => {
  const stored = [entry('k1', 'de', 'Hallo'), entry('k2', 'en', 'Hello')];
  assert.deepEqual(
    [...localizedValues(list(), stored)],
    [
      ['de', 'Hallo'],
      ['en', 'Hello'],
    ],
  );
  const version4 = [
    { _key: 'en', _type: VALUE_TYPE, value: 'Hello' },
    { _key: 'de', _type: VALUE_TYPE, value: 'Hallo' },
  ];
  assert.deepEqual(
    [...localizedValues(list('key'), version4)],
    [
      ['en', 'Hello'],
      ['de', 'Hallo'],
    ],
  );
  assert.equal(entryLanguage({ _key: 'a1b2c3d4e5f6', language: 'de-CH', value: 'x' }), 'de-CH');
  assert.equal(entryLanguage({ _key: 'pt_BR', value: 'x' }), 'pt_BR', 'a version 4 key is the language');
  assert.equal(entryLanguage({ _key: 'k', language: 'not a language', value: 'x' }), undefined, 'a `language` that is no code names none');
  assert.equal(entryLanguage({ _key: '4f2a', value: 'x' }), undefined, 'a random key is not a language');
  assert.equal(entryLanguage('de'), undefined);
});

test('what is not an entry is not a translation, and a language is read once', () => {
  const stored: RemoteValue = ['loose', entry('k1', 'de', 'Erste'), entry('k2', 'de', 'Zweite'), { _key: 'k3', _type: VALUE_TYPE, language: 'en' }];
  assert.deepEqual([...localizedValues(list(), stored)], [['de', 'Erste']], 'the first entry of a language; one with no value holds nothing');
  assert.deepEqual([...localizedValues(list(), 'text')], [], 'a value that is no list holds no language');
  assert.deepEqual([...localizedValues(list(), undefined)], []);
  assert.deepEqual([...localizedValues(group(), ['a'])], [], 'a list is not a group');
});

test('a group reads its language keys and skips system keys', () => {
  const stored = { _type: 'localeString', de: 'Hallo', en: 'Hello' };
  assert.deepEqual(
    [...localizedValues(group(), stored)],
    [
      ['de', 'Hallo'],
      ['en', 'Hello'],
    ],
  );
  assert.equal(localizedPrimary(group(), stored), 'Hallo');
  assert.equal(localizedPrimary(group(), { en: 'Hello' }), 'Hello', 'the first language that holds a value, when the primary holds none');
  assert.equal(localizedPrimary(group(), undefined), undefined);
});

test('languages are the site’s in its order, then any other the value holds', () => {
  const stored = [entry('k0', 'fr', 'Salut'), entry('k1', 'en', 'Hello')];
  assert.deepEqual(
    localizedLanguages(list(), stored).map((language) => language.id),
    ['de', 'en', 'fr'],
  );
  assert.equal(localizedPrimary(list(), stored), 'Hello', 'configured order decides, not stored order');
  const unconfigured: RemoteLocalizedType = { ...list(), languages: [] };
  assert.deepEqual(localizedLanguages(unconfigured, stored), [
    { id: 'fr', title: '' },
    { id: 'en', title: '' },
  ]);
});

test('writing a language keeps every other entry key for key', () => {
  const stored = [entry('k1', 'de', 'Hallo'), entry('k2', 'en', 'Hello')];
  assert.deepEqual(write(list(), stored, 'en', 'Hi'), [entry('k1', 'de', 'Hallo'), entry('k2', 'en', 'Hi')]);
  assert.deepEqual(stored[1], entry('k2', 'en', 'Hello'), 'the stored value is not changed in place');
});

test('a missing language gets an entry of the right type, a fresh key and its language', () => {
  const stored = [entry('k1', 'de', 'Hallo')];
  assert.deepEqual(write(list(), stored, 'en', 'Hello'), [entry('k1', 'de', 'Hallo'), entry('fresh', 'en', 'Hello')]);
  assert.deepEqual(write(list(), undefined, 'de', 'Hallo'), [entry('fresh', 'de', 'Hallo')], 'the first entry of an empty field');
});

test('a version 4 list gets version 4 entries; an empty list follows the site’s plugin', () => {
  const version4 = [{ _key: 'de', _type: VALUE_TYPE, value: 'Hallo' }];
  const expected = [
    { _key: 'de', _type: VALUE_TYPE, value: 'Hallo' },
    { _key: 'en', _type: VALUE_TYPE, value: 'Hello' },
  ];
  assert.deepEqual(write(list('field'), version4, 'en', 'Hello'), expected, 'the entries beside it decide, whatever the config says');
  assert.deepEqual(write(list('key'), undefined, 'en', 'Hello'), [{ _key: 'en', _type: VALUE_TYPE, value: 'Hello' }]);
  assert.deepEqual(
    write(list('key'), [entry('k1', 'de', 'Hallo')], 'en', 'Hello'),
    [entry('k1', 'de', 'Hallo'), entry('fresh', 'en', 'Hello')],
    'a list already written with `language` keeps being written so',
  );
  assert.deepEqual(write(list('key'), version4, 'de', 'Guten Tag'), [{ _key: 'de', _type: VALUE_TYPE, value: 'Guten Tag' }], 'an edit adds no `language`');
});

test('a list whose entries carry no type gets new entries without one', () => {
  const bare: RemoteLocalizedType = { ...list(), storage: { shape: 'array', languageIn: 'field' } };
  assert.deepEqual(write(bare, [{ _key: 'a1', language: 'de', value: 'Hallo' }], 'en', 'Hello'), [
    { _key: 'a1', language: 'de', value: 'Hallo' },
    { _key: 'fresh', language: 'en', value: 'Hello' },
  ]);
  assert.deepEqual(parseRemoteType(bare), bare, 'and crosses the wire so');
});

test('emptying a language removes its entry, and the last one removes the field', () => {
  const stored = [entry('k1', 'de', 'Hallo'), entry('k2', 'en', 'Hello'), entry('k3', 'en', 'stray')];
  const once = write(list(), stored, 'en', undefined);
  assert.deepEqual(once, [entry('k1', 'de', 'Hallo'), entry('k3', 'en', 'stray')], 'only the entry that was shown goes');
  assert.equal(localizedValues(list(), once).get('en'), 'stray', 'a second entry nobody had seen now shows in its place');
  assert.deepEqual(write(list(), once, 'en', undefined), [entry('k1', 'de', 'Hallo')], 'and can be removed in turn');
  assert.equal(write(list(), [entry('k1', 'de', 'Hallo')], 'de', undefined), undefined);
  assert.equal(write(list(), undefined, 'de', undefined), undefined);
  assert.deepEqual(write(list(), stored, 'fr', undefined), stored, 'emptying a language that holds nothing changes nothing');
});

test('what is shown is what is written and cleared: the first entry of a language that holds a value', () => {
  const placeholder = { _key: 'p', _type: VALUE_TYPE, language: 'de' };
  const stored = [placeholder, entry('k1', 'de', 'echt'), entry('k2', 'en', 'real')];
  assert.equal(localizedValues(list(), stored).get('de'), 'echt', 'an entry with no value shows nothing');
  assert.deepEqual(write(list(), stored, 'de', 'neu'), [placeholder, entry('k1', 'de', 'neu'), entry('k2', 'en', 'real')], 'the shown entry is the one edited');
  const emptied = write(list(), stored, 'de', undefined);
  assert.deepEqual(emptied, [placeholder, entry('k2', 'en', 'real')], 'and the one removed');
  assert.equal(localizedValues(list(), emptied).get('de'), undefined, 'so the cleared text does not come back');
  assert.deepEqual(
    write(list(), emptied, 'de', 'wieder'),
    [{ ...placeholder, value: 'wieder' }, entry('k2', 'en', 'real')],
    'a placeholder is filled, not doubled',
  );
  assert.deepEqual(write(list(), [placeholder], 'de', undefined), undefined, 'clearing a language that shows nothing removes its placeholder');
});

test('a group is written back as a group, with its type name where it has one', () => {
  assert.deepEqual(write(group(), { de: 'Hallo' }, 'en', 'Hello'), { de: 'Hallo', en: 'Hello' });
  assert.deepEqual(write(group(), { de: 'Hallo', en: 'Hello' }, 'en', undefined), { de: 'Hallo' });
  assert.equal(write(group(), { _type: 'localeString', de: 'Hallo' }, 'de', undefined), undefined, 'only system keys left is nothing left');
  assert.deepEqual(write(group('localeString'), undefined, 'de', 'Hallo'), { _type: 'localeString', de: 'Hallo' });
  assert.deepEqual(
    write(group('localeString'), { _type: 'older', de: 'Hallo' }, 'en', 'Hello'),
    { _type: 'older', de: 'Hallo', en: 'Hello' },
    'a stored type stands',
  );
  assert.deepEqual(write(group(), undefined, 'de', 'Hallo'), { de: 'Hallo' }, 'an unnamed group is given no type');
});

test('a translated group that is a list item keeps its key and type, even with no language left', () => {
  const item = { _key: 'row1', _type: 'localeString' };
  const written = write(group('localeString'), item, 'de', 'Hallo');
  assert.deepEqual(written, { _type: 'localeString', _key: 'row1', de: 'Hallo' }, 'the first language written keeps the row’s identity');
  assert.deepEqual(write(group('localeString'), written, 'de', undefined), { _type: 'localeString', _key: 'row1' }, 'emptied, the row stays in its list');
  assert.deepEqual(write(group(), { _key: 'row2', de: 'Hallo' }, 'de', undefined), { _key: 'row2' });
  assert.deepEqual(
    write(group('localeString'), { _key: 'row3' }, 'en', 'Hello'),
    { _type: 'localeString', _key: 'row3', en: 'Hello' },
    'a row that had no type is given its name',
  );
});

test('a write under anything but a language code is a programmer error', () => {
  assert.throws(() => write(list(), undefined, '_type', 'x'), /written under a language code/);
  assert.throws(() => write(group(), undefined, 'de.value', 'x'), /written under a language code/);
});

test('rich text and other values travel whole', () => {
  const blocks = [{ _type: 'block', _key: 'b1', children: [{ _type: 'span', _key: 's1', text: 'Hallo' }] }];
  const type: RemoteLocalizedType = { ...list(), of: { kind: 'richText' } };
  const written = write(type, undefined, 'de', blocks);
  assert.deepEqual(written, [{ _key: 'fresh', _type: VALUE_TYPE, language: 'de', value: blocks }]);
  assert.equal(localizedValues(type, written).get('de'), blocks, 'the very value written is the one read back');
});

test('a list is taken for translations only when every item is an entry that names a language', () => {
  assert.deepEqual(localizedListStorage([entry('k1', 'de', 'a'), entry('k2', 'en', 'b')]), { shape: 'array', valueType: VALUE_TYPE, languageIn: 'field' });
  assert.deepEqual(localizedListStorage([{ _key: 'de', _type: VALUE_TYPE, value: 'a' }]), { shape: 'array', valueType: VALUE_TYPE, languageIn: 'key' });
  assert.equal(localizedListStorage([]), undefined, 'an empty list says nothing');
  assert.equal(localizedListStorage([entry('k1', 'de', 'a'), 'loose']), undefined, 'mixed with plain items');
  assert.equal(localizedListStorage([entry('k1', 'de', 'a'), { _key: 'k2', _type: 'cta', language: 'en', value: 'b' }]), undefined, 'mixed with another type');
  assert.equal(localizedListStorage([{ _key: '9f3c', _type: VALUE_TYPE, value: 'a' }]), undefined, 'an entry that names no language');
  assert.equal(localizedListStorage([{ _key: 'de', _type: 'internationalizedArrayString', value: 'a' }]), undefined, 'the list type is not the entry type');
  assert.equal(localizedListStorage([{ _key: 'de', _type: 'block', children: [] }]), undefined, 'rich text is not translations');
  // Content a script wrote, as the plugin's own examples show it: no `_type`, a language and a value.
  assert.deepEqual(
    localizedListStorage([
      { _key: 'a1', language: 'de', value: 'a' },
      { language: 'en', value: 'b' },
    ]),
    { shape: 'array', languageIn: 'field' },
  );
  assert.deepEqual(
    localizedListStorage([entry('k1', 'de', 'a'), { _key: 'k2', language: 'en', value: 'b' }]),
    { shape: 'array', valueType: VALUE_TYPE, languageIn: 'field' },
    'beside typed entries, the type they carry is the list’s',
  );
  assert.equal(localizedListStorage([{ _key: 'de', value: 'a' }]), undefined, 'a key alone is no language without the plugin’s type');
  assert.equal(
    localizedListStorage([{ _key: 'k', language: 'de', value: 'a', label: 'extra' }]),
    undefined,
    'anything more than language and value is some other item',
  );
  assert.equal(localizedListStorage([{ _key: 'k', language: 'de' }]), undefined, 'no value, no entry');
  assert.equal(localizedListStorage([{ _key: 'k', language: 'JavaScript 2015', value: 3 }]), undefined, 'a `language` that is no code');
  assert.equal(
    localizedListStorage([entry('k1', 'de', 'a'), { _key: 'k2', _type: 'internationalizedArrayTextValue', language: 'en', value: 'b' }]),
    undefined,
    'two entry types are two fields’ content, not one',
  );
});

test('a site that lists its languages: a group is a translation only when every key is one of them', () => {
  const ids = (names: readonly string[], configured = LANGUAGES, holds: 'words' | 'other' = 'words') =>
    localizedObjectLanguages(
      names.map((name) => ({ name, title: undefined })),
      configured,
      holds,
    )?.map((language) => language.id);
  assert.deepEqual(ids(['en', 'de']), ['de', 'en'], 'the site’s order, primary first');
  assert.deepEqual(ids(['de', 'en'], LANGUAGES, 'other'), ['de', 'en'], 'its own languages are believed for any value');
  const northern = [
    { id: 'sr-Latn', title: 'Srpski' },
    { id: 'nb-NO', title: 'Norsk' },
    { id: 'no', title: 'Norsk' },
    { id: 'it', title: 'Italiano' },
  ];
  assert.deepEqual(ids(['nb-NO', 'sr-Latn'], northern), ['sr-Latn', 'nb-NO']);
  assert.deepEqual(ids(['it', 'no'], northern), ['no', 'it'], 'a code that is also a word is a language where the site says so');
  assert.equal(ids(['de', 'fr']), undefined, 'a key the site does not list is never guessed to be a language');
  assert.equal(ids(['to', 'as']), undefined, 'a link’s `to` and `as` are not Tongan and Assamese');
  assert.equal(ids(['id', 'no']), undefined);
  assert.equal(ids(['de']), undefined, 'one key alone is never enough');
  assert.equal(ids(['de', 'en', 'label']), undefined, 'a key that is no language');
  assert.equal(ids(['de', 'de']), undefined, 'a key twice');
  assert.equal(ids([]), undefined);
});

test('a site that lists no languages: only keys that can hardly be anything else are languages', () => {
  const ids = (keys: readonly (string | readonly [string, string])[], holds: 'words' | 'other' = 'words') =>
    localizedObjectLanguages(
      keys.map((key) => (typeof key === 'string' ? { name: key, title: undefined } : { name: key[0], title: key[1] })),
      [],
      holds,
    )?.map((language) => language.id);
  assert.deepEqual(ids(['de', 'en']), ['de', 'en'], 'the group’s own order');
  assert.deepEqual(ids(['fr', 'es', 'pt_BR', 'de-CH']), ['fr', 'es', 'pt_BR', 'de-CH']);
  // Two-letter words and units, each a real language code.
  for (const pair of [
    ['to', 'as'],
    ['id', 'no'],
    ['is', 'or'],
    ['my', 'in'],
    ['it', 'so'],
    ['be', 'he'],
    ['am', 'km'],
    ['mi', 'hr'],
    ['st', 'en'],
    ['de', 'it'],
    ['tl', 'tr'],
    ['in', 'fr'],
    ['km', 'mi'],
  ]) {
    assert.equal(ids(pair), undefined, pair.join(', '));
  }
  assert.equal(ids(['km', 'mi'], 'other'), undefined);
  assert.equal(ids(['de', 'en'], 'other'), undefined, 'numbers under guessed keys are not translations');
  assert.equal(ids(['lat', 'lng']), undefined, 'three letters are field names');
  assert.equal(ids(['min', 'max']), undefined);
  assert.equal(ids(['xx', 'qq']), undefined, 'two letters that are no language');
  // A schema's own titles settle it either way.
  assert.deepEqual(
    ids([
      ['it', 'Italiano'],
      ['no', 'Norsk'],
    ]),
    ['it', 'no'],
    'titled as the languages they are',
  );
  assert.deepEqual(
    ids([
      ['de', 'German'],
      ['en', 'EN'],
      ['fr', 'Text (Français)'],
    ]),
    ['de', 'en', 'fr'],
    'in English, as the code, or inside a longer title',
  );
  assert.deepEqual(
    ids([
      ['de', 'Deutsch'],
      ['en', 'Englisch'],
    ]),
    ['de', 'en'],
    'in the language of the key beside it',
  );
  assert.deepEqual(
    ids([
      ['de', 'Allemand'],
      ['en', 'Anglais'],
      ['fr', 'Français'],
    ]),
    ['de', 'en', 'fr'],
  );
  assert.deepEqual(
    ids([
      ['de', 'Alemán'],
      ['en', 'Inglés'],
    ]),
    ['de', 'en'],
    'or in a language Stacki’s own interface is shown in',
  );
  assert.deepEqual(
    ids([
      ['tl', 'Filipino'],
      ['tr', 'Türkçe'],
    ]),
    ['tl', 'tr'],
    'titled, a code that is also an abbreviation is a language',
  );
  assert.equal(
    ids([
      ['tl', 'Top left'],
      ['tr', 'Top right'],
    ]),
    undefined,
  );
  assert.equal(
    ids([
      ['de', 'Description'],
      ['en', 'Entry'],
    ]),
    undefined,
    'titles that name no language',
  );
  assert.equal(
    ids([
      ['to', 'Link target'],
      ['as', 'Shown as'],
    ]),
    undefined,
  );
  assert.equal(
    ids([
      ['de', 'Deutsch'],
      ['en', 'Notes'],
    ]),
    undefined,
    'one title that names no language is enough to refuse',
  );
  assert.equal(looksLikeLanguage('de'), true);
  assert.equal(looksLikeLanguage('zh-Hans'), true);
  assert.equal(looksLikeLanguage('DE'), false, 'a language code is written in lower case');
  assert.equal(looksLikeLanguage('title'), false);
  assert.equal(looksLikeLanguage('de-CH-1996'), false);
});

test('a group’s other keys are never read as languages, however they are spelled', () => {
  const stored = { _type: 'figure', de: 'Hallo', en: 'Hello', alt: 'x', caption: 'y', fr: 'not listed' };
  assert.deepEqual(
    [...localizedValues(group(), stored)],
    [
      ['de', 'Hallo'],
      ['en', 'Hello'],
    ],
  );
  assert.deepEqual(
    localizedLanguages(group(), stored).map((language) => language.id),
    ['de', 'en'],
  );
  assert.deepEqual(
    write(group(), stored, 'en', undefined),
    { _type: 'figure', de: 'Hallo', alt: 'x', caption: 'y', fr: 'not listed' },
    'and are written back untouched',
  );
  assert.equal(write(group(), { alt: 'x', de: 'Hallo' }, 'de', undefined), undefined, 'a group with no language left is emptied');
});

test('a language is named by the site, else by the platform in the language on screen, else by its code', () => {
  assert.equal(languageTitle({ id: 'de', title: 'Deutsch (CH)' }, 'en'), 'Deutsch (CH)');
  assert.equal(languageTitle({ id: 'de', title: '' }, 'en'), 'German');
  assert.equal(languageTitle({ id: 'en', title: '' }, 'de'), 'Englisch');
  assert.equal(languageTitle({ id: 'de', title: '' }, 'fr'), 'Allemand', 'a label starts with a capital');
  assert.equal(languageTitle({ id: 'pt_BR', title: '' }, 'en'), 'Brazilian Portuguese', 'an underscore is read as a hyphen');
  assert.equal(languageTitle({ id: 'qqq', title: '' }, 'en'), 'qqq', 'a code the platform does not know is shown as it is');
});

test('a table reads a translated field as its primary language, and any other field as itself', () => {
  assert.deepEqual(primaryView(list(), [entry('k2', 'en', 'Hello'), entry('k1', 'de', 'Hallo')]), { type: text, value: 'Hallo' });
  assert.deepEqual(primaryView(list(), undefined), { type: text, value: undefined });
  assert.deepEqual(primaryView(text, 'plain'), { type: text, value: 'plain' });
  assert.equal(plainTypeOf(group()), text);
  assert.equal(plainTypeOf(text), text);
});

test('a document’s languages come from every translated field, however deep, each once', () => {
  const nested = { kind: 'object', name: 'hero', fields: [{ name: 'claim', title: '', description: '', required: false, rules: [], type: group() }] } as const;
  const inList = { kind: 'array', of: [nested] } as const;
  const field = (type: RemoteType, value?: RemoteValue) => ({ type, value });
  assert.deepEqual(documentLanguages([field(text, 'x'), field(inList)]), LANGUAGES);
  assert.deepEqual(documentLanguages([field(text, 'x')]), [], 'no translated field, no languages');
  const untitled: RemoteLocalizedType = { ...list(), languages: [{ id: 'de', title: '' }] };
  assert.deepEqual(
    documentLanguages([field(untitled, [entry('k', 'fr', 'Salut')]), field(group())]),
    [
      { id: 'de', title: 'Deutsch' },
      { id: 'en', title: 'English' },
      { id: 'fr', title: '' },
    ],
    'a title wins over none; a language only a value holds comes after the site’s own',
  );
  // A type that holds itself is walked once.
  const fields: RemoteSchemaField[] = [];
  const itself: RemoteType = { kind: 'object', name: 'node', fields };
  fields.push({ name: 'children', title: '', description: '', required: false, rules: [], type: { kind: 'array', of: [itself] } });
  fields.push({ name: 'label', title: '', description: '', required: false, rules: [], type: list() });
  assert.deepEqual(documentLanguages([field(itself)]), LANGUAGES);
});

test('the type crosses the wire whole, and each invalid form is refused', () => {
  assert.deepEqual(parseRemoteType(list('key')), list('key'));
  assert.deepEqual(parseRemoteType(group('localeString')), group('localeString'));
  assert.deepEqual(parseRemoteType({ ...group(), of: { kind: 'richText' } }).kind, 'localized');
  const bad = (change: object) => () => parseRemoteType({ ...list(), ...change });
  assert.throws(bad({ of: list() }), /cannot hold a translated field/, 'never nested');
  assert.throws(bad({ storage: { shape: 'array', valueType: VALUE_TYPE } }), /Invalid translated field storage/, 'a list says where its language is');
  assert.throws(bad({ storage: { shape: 'array', valueType: 'a b', languageIn: 'field' } }), /Invalid field or type name/);
  assert.throws(bad({ storage: { shape: 'table' } }), /Invalid translated field storage/);
  assert.throws(bad({ storage: undefined }), /Expected/);
  assert.throws(bad({ languages: [{ id: 'de"]', title: '' }] }), /Invalid language code/, 'a language is a code, never query text');
  assert.throws(bad({ languages: [{ id: 'de' }] }), /Expected string/);
  assert.throws(bad({ languages: [LANGUAGES[0], LANGUAGES[0]] }), /listed twice/);
  assert.throws(bad({ languages: 'de' }), /Expected a list/);
  assert.throws(bad({ of: undefined }), /Expected/);
  assert.equal(parseRemoteType({ ...list(), unsettled: true }).kind, 'localized');
  assert.deepEqual(parseRemoteType({ ...list(), unsettled: true }), { ...list(), unsettled: true }, 'a field whose kind is not known says so across the wire');
  assert.throws(bad({ unsettled: false }), /Invalid translated field/, 'settled is said by leaving it out');
  assert.throws(bad({ unsettled: 'yes' }), /Invalid translated field/);
});

test('checks a schema states for single languages cross the wire', () => {
  const checked = { ...group(), languageChecks: [{ language: 'de', required: true, rules: [{ level: 'error', kind: 'max', limit: 60 }] }] };
  assert.deepEqual(parseRemoteType(checked), checked);
  const bad = (languageChecks: unknown) => () => parseRemoteType({ ...group(), languageChecks });
  assert.throws(bad([{ language: 'de', rules: [] }]), /Invalid language checks/);
  assert.throws(bad([{ language: 'not a code', required: true, rules: [] }]), /Invalid language checks/);
  assert.throws(bad([{ language: 'de', required: true, rules: [{ level: 'error', kind: 'shout' }] }]), /Unknown rule/);
  assert.throws(bad('de'), /Expected a list/);
});

test('a field of a site whose config lists no languages is edited in the document’s languages', () => {
  const unlisted: RemoteLocalizedType = { ...list(), languages: [] };
  const document = [
    { id: 'de', title: '' },
    { id: 'en', title: '' },
  ];
  const ids = (type: RemoteLocalizedType, value: RemoteValue | undefined, languages = document) =>
    editableLanguages(type, value, languages).map((language) => language.id);
  assert.deepEqual(ids(unlisted, undefined), ['de', 'en'], 'an empty field can be written in the languages its neighbours are');
  assert.deepEqual(ids(unlisted, [entry('k', 'de', 'Hallo')]), ['de', 'en'], 'a field holding one language can get the second');
  assert.deepEqual(ids(unlisted, [entry('k', 'fr', 'Salut')]), ['de', 'en', 'fr'], 'a language only this field holds comes after');
  assert.deepEqual(ids(unlisted, undefined, []), [], 'no document around it, nothing added');
  assert.deepEqual(ids(list(), undefined, [{ id: 'fr', title: '' }]), ['de', 'en'], 'a site that lists its languages is edited in those');
  assert.deepEqual(ids(group(), undefined, [{ id: 'fr', title: '' }]), ['de', 'en'], 'a group has the languages its schema declares');
});

test('a field whose kind is not known is never written', () => {
  assert.throws(() => write({ ...list(), unsettled: true }, undefined, 'de', 'text into what may be rich text'), /kind is not known/);
});

test('a document with a translated field survives the type table', () => {
  const inner = { kind: 'object', name: 'seo', fields: [{ name: 'title', title: '', description: '', required: false, rules: [], type: text }] } as const;
  const translated: RemoteLocalizedType = { ...list(), of: inner };
  const fieldOf = (name: string) => ({ name, title: '', description: '', required: false, rules: [], type: translated, value: undefined });
  const document = {
    id: 'a',
    type: 'page',
    status: 'draft' as const,
    // The same type twice sends it through the table, where its inner type must be joined back.
    fields: [fieldOf('seo'), fieldOf('seoAlt')],
    assets: [],
    editedAt: undefined,
    publishedAt: undefined,
    editURL: undefined,
  };
  const wire = wireRemoteDocument(document);
  assert.ok(wire.typeTable !== undefined, 'a type met twice is tabled');
  const parsed = parseRemoteDocument(JSON.parse(JSON.stringify(wire)));
  assert.deepEqual(parsed.fields[0]?.type, translated);
  assert.equal(parsed.fields[0]?.type, parsed.fields[1]?.type, 'one type, joined back once');
});
