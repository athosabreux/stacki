// Goal: a list whose items hold translation calls reads as a list of texts. On a real page, `segments={[{ type:
// "text", value: txt("about.linien1") }, { type: "image", value: bild("hero-2", txt("alt.essbereich")) }, …]}` showed
// rows named "text / No alt text / muted" and a `value` field of code; a component's default `[t("features.karte1",
// locale), …]` showed rows of code. Each row must read as its words in the canvas's language, an image row as its alt
// text (or the file its code names), and the field that is a call must be the translation's text field, never the
// field of a prop that happens to share its name.
// Method: the list editor's own reader (arrayValue.ts) over those two lists as the files write them, and the pure
// row model (listItemTranslations.ts) over a host that knows three calls. No window is opened: what a row is called
// and which field is a translation is decided here, and the components only draw it.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type * as ArrayValueModule from '../../../src/features/props/arrayValue.ts';
import type * as ItemTranslationsModule from '../../../src/features/props/listItemTranslations.ts';
import type * as ExtrasModule from '../../../src/features/props/propFieldExtras.ts';
import type { PropFieldExtra, PropFieldTranslation, PropFieldTranslations } from '../../../src/features/props/propFieldExtras.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isArrayValue = (value: unknown): value is typeof ArrayValueModule => isRecord(value) && typeof value['arrayItems'] === 'function';
const isItemTranslations = (value: unknown): value is typeof ItemTranslationsModule => isRecord(value) && typeof value['translatedItemLabel'] === 'function';

function load<T>(file: string, check: (value: unknown) => value is T): T {
  assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
  const loaded = loadRenderer(file);
  assert.ok(check(loaded), `${file} exports what this test calls`);
  return loaded;
}

const { arrayItems, itemLabel } = load('src/features/props/arrayValue.ts', isArrayValue);
const { translatedItemLabel, translatedImageAlt, imageCodeFields, imageNameOf, itemFieldExtras, wordsReader, translationWordsOf } = load(
  'src/features/props/listItemTranslations.ts',
  isItemTranslations,
);

function field(value: string, placeholder = ''): PropFieldTranslation {
  return { value, placeholder, state: 'own', note: '', tip: '', onCommit: undefined, onReset: undefined };
}

// What the host read: three calls, one of them an entry that is empty and stands for the primary language's words.
const KNOWN = new Map<string, PropFieldTranslation>([
  ['txt("about.linien1")', field('Klare Linien')],
  ['txt("about.linien2")', field('', 'warme\nMaterialien')],
  ['txt("alt.essbereich")', field('Essbereich mit Holztisch')],
  ['t("features.karte1", locale)', field('Zeitloses Interior')],
]);
const translations: PropFieldTranslations = {
  of: (expression) => KNOWN.get(expression),
  within: (code) => [...KNOWN].find(([call]) => code.includes(call))?.[1],
};
const words = wordsReader(translations);
const none = wordsReader(undefined);

const SEGMENTS = [
  '[',
  '  { type: "text", value: txt("about.linien1") },',
  '  { type: "image", value: bild("hero-2", txt("alt.essbereich")), imgClass: "is-img-heading-featured-large" },',
  '  { type: "muted", value: txt("about.linien2") },',
  '  { type: "text", value: txt("about.linien1") + "!" },',
  '  { type: "image", value: bild("hero-3") },',
  '  { type: "text", value: "Written here" },',
  ']',
].join('\n');

function itemsOf(code: string): readonly ArrayValueModule.Item[] {
  const items = arrayItems(code, 0, 'bindable');
  assert.ok(items !== undefined, 'the list editor reads the list');
  return items;
}

test('a row named by a translation call reads as its words; a row named by words or by other code reads as before', () => {
  const items = itemsOf(SEGMENTS);
  assert.deepEqual(
    items.map((item) => translatedItemLabel(item, words)),
    ['Klare Linien', undefined, 'warme Materialien', undefined, undefined, undefined],
    'an empty entry reads as the words it stands for, on one line; a joined string and a picture are not a text',
  );
  // What the rows said before, and still say without a host that reads translations.
  assert.deepEqual(items.map(itemLabel), ['text', 'image', 'muted', 'text', 'image', 'Written here']);
  assert.deepEqual(
    items.map((item) => translatedItemLabel(item, none)),
    [undefined, undefined, undefined, undefined, undefined, undefined],
  );
});

test('a component\u2019s default list of calls is a list of texts, and a field of its own name wins over a later one', () => {
  const defaults = itemsOf('[t("features.karte1", locale), t("features.karte2", locale), "Literal", 3]');
  assert.deepEqual(
    defaults.map((item) => translatedItemLabel(item, words)),
    ['Zeitloses Interior', undefined, undefined, undefined],
    'a call the host could not read stays the code it is',
  );
  const [named] = itemsOf('[{ id: "a", note: "Words first", label: txt("about.linien1") }]');
  assert.ok(named !== undefined);
  assert.equal(translatedItemLabel(named, words), 'Klare Linien', '`label` names the row, as it does when it is words');
  const [worded] = itemsOf('[{ label: "Words", value: txt("about.linien1") }]');
  assert.ok(worded !== undefined);
  assert.equal(translatedItemLabel(worded, words), undefined, 'words written in the list name the row themselves');
});

test('an image row reads as the alt text a call gives, else as the file its code names', () => {
  const items = itemsOf(SEGMENTS);
  const [, picture, , , bare] = items;
  assert.ok(picture !== undefined && bare !== undefined);
  // The item's type names no picture field the editor knows (`value: Bild`): every field of code is looked at.
  const sources = imageCodeFields(picture, undefined);
  assert.deepEqual(
    sources.map((entry) => entry.key),
    ['value'],
    'the tag and the class are words, not code',
  );
  assert.equal(translatedImageAlt(picture, sources, words), 'Essbereich mit Holztisch');
  assert.equal(translatedImageAlt(bare, imageCodeFields(bare, undefined), words), undefined);
  assert.equal(imageNameOf(imageCodeFields(bare, undefined)), 'hero-3');
  const [direct] = itemsOf('[{ src: "/images/team.jpg", alt: txt("alt.essbereich"), wide: true }]');
  assert.ok(direct !== undefined);
  const source = direct.fields?.find((entry) => entry.key === 'src');
  assert.equal(translatedImageAlt(direct, imageCodeFields(direct, source), words), 'Essbereich mit Holztisch');
  // A path written as words keeps saying that it has no alt text; code names its file.
  assert.deepEqual(imageCodeFields(direct, source), [], 'a path written as words is no code');
  assert.equal(imageNameOf(imageCodeFields(direct, source)), undefined);
  assert.equal(imageNameOf([{ key: 'src', keyQuote: undefined, text: 'image("/img/team photo.jpg?w=800", 800)', quote: undefined }]), 'team photo.jpg');
  assert.equal(imageNameOf([{ key: 'src', keyQuote: undefined, text: 'heroImage', quote: undefined }]), undefined);
  assert.equal(imageNameOf([]), undefined);
});

test('the words a translation shows: its own, else the ones an empty entry stands for, else none', () => {
  assert.equal(translationWordsOf(field('Own')), 'Own');
  assert.equal(translationWordsOf(field('', 'Inherited')), 'Inherited');
  assert.equal(translationWordsOf(field('  ', '')), undefined);
  assert.equal(translationWordsOf(undefined), undefined);
});

test('an item\u2019s field is the translation its own code reads, never the one of a prop that shares its name', () => {
  const propOwn = field('The prop\u2019s own words');
  const outer = (name: string): PropFieldExtra | undefined => (name === 'value' ? { translation: propOwn, translations, lockedReason: 'locked' } : undefined);
  const call = itemFieldExtras(outer, 'value', { translation: KNOWN.get('txt("about.linien1")'), inside: undefined });
  assert.equal(call('value')?.translation?.value, 'Klare Linien');
  assert.equal(call('value')?.translations, undefined, 'the prop\u2019s list of calls is not the field\u2019s');
  assert.equal(call('value')?.lockedReason, 'locked', 'what else the host says of the name is kept');
  const code = itemFieldExtras(outer, 'value', { translation: undefined, inside: KNOWN.get('txt("alt.essbereich")') });
  assert.equal(code('value')?.translationInside?.value, 'Essbereich mit Holztisch', 'a text handed on inside the code is offered beside it');
  assert.equal(code('value')?.translation, undefined, 'a field of code is not drawn as the prop\u2019s text');
  assert.equal(itemFieldExtras(outer, 'value', { translation: undefined, inside: undefined })('other'), undefined);
  assert.equal(itemFieldExtras(undefined, 'value', { translation: undefined, inside: undefined })('value')?.translation, undefined);
});

test('only one call hands a text on: a list, a joined string and a comparison show no text beside their code', () => {
  const isExtras = (value: unknown): value is typeof ExtrasModule => isRecord(value) && typeof value['handsTextOn'] === 'function';
  const { handsTextOn } = load('src/features/props/propFieldExtras.ts', isExtras);
  for (const code of ['bild("hero-2", txt("alt.essbereich"))', ' lib.image("a", t("b", locale)) ']) {
    assert.equal(handsTextOn(code), true, code);
  }
  for (const code of ['[txt("a")]', '{ a: txt("a") }', 'txt("a") + "!"', 'kind(txt("a")) === "x"', 'size(x) > 2', 'a(b) ? c(d) : e(f)', 'name', 'f(x) !== y']) {
    assert.equal(handsTextOn(code), false, code);
  }
});
