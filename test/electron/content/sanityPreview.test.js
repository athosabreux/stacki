// Goal: list rows are titled, subtitled and pictured the way the site's Studio lists them —
// from the schema's `preview.select`, through references, with values a `prepare` function
// would have used shown as they are — and a path is never anything but plain field names.
// A title or subtitle that is translated reads in the site's primary language, whichever way it is stored.
// Method: projections are built from previews shaped like real ones and compared; rows the
// query could return are read back into titles, subtitles and pictures. Each way a translated
// value is read is checked as written, and text that is no field name or language code is refused.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fallbackTitle, previewOf, previewProjection, titleSelection, translatedReads } = require('#dist/electron/content/sanityPreview.js');
const { cellsProjection } = require('#dist/electron/content/sanityContent.js');

// A translated list's entries, as a query tells them from any other list item: a `value` under a language, or
// under the plugin's own type where a version 4 entry names its language only in `_key`.
const anyEntry = (value) => `${value}[defined(value) && (defined(language) || string::startsWith(_type, "internationalizedArray"))][0].value`;
const entryIn = (value, language) => `${value}[defined(value) && (language == "${language}" || _key == "${language}")][0].value`;
// How a title reads a field: each translation and the value itself, each only where it is text.
const titled = (value, languages, last = value) =>
  [...(languages.length > 0 ? [entryIn(value, languages[0])] : []), anyEntry(value), ...languages.map((language) => `${value}["${language}"]`), last]
    .map((read) => `string(${read})`)
    .join(', ');

test('a projection reads title, subtitle and picture, through references', () => {
  const projection = previewProjection({
    title: 'name',
    media: 'image',
    parts: [{ key: 'campus', path: 'campus.name' }],
  });
  assert.ok(projection.includes(`"title": coalesce(coalesce(${titled('name', [])}), ${titled('title', [])}, ${titled('name', [])}, `), projection);
  assert.match(projection, /"media": coalesce\(image\.asset->url\)/, 'a picture is never read as a translation');
  // A subtitle value is read as it is: a list there is counted, not passed over.
  assert.ok(projection.includes(`"part0_campus": coalesce(${anyEntry('campus->name')}, campus->name, ${anyEntry('campus.name')}, campus.name)`), projection);
  assert.match(previewProjection(undefined), /^"preview": \{"title": coalesce\(string\(title\[defined\(value\)/);
  assert.match(previewProjection(undefined), /, slug\.current, _id\)\}$/, 'the slug and the id still close the title');
});

test('a translated value reads in the primary language: its entry, else the first, else the group’s key', () => {
  assert.deepEqual(translatedReads('title', []), [anyEntry('title')], 'languages unknown: the first entry of the list');
  assert.deepEqual(translatedReads('title', ['de', 'en']), [entryIn('title', 'de'), anyEntry('title'), 'title["de"]', 'title["en"]']);
  assert.deepEqual(translatedReads('a->b', ['pt_BR']), [entryIn('a->b', 'pt_BR'), anyEntry('a->b'), 'a->b["pt_BR"]']);
  assert.equal(
    translatedReads('title', ['de']).join(' ').includes('_type =='),
    false,
    'an entry is told by what it holds, not by a type a script may not write',
  );
  assert.equal(
    fallbackTitle(['de']),
    ['title', 'name', 'heading', 'label'].map((key) => titled(key, ['de'])).join(', ') + ', slug.current',
    'a name field that is not text (an empty translated list, translated rich text) is passed over for the next',
  );
});

test('a title path into a translated list reads the primary language, then the place it names', () => {
  // The title's own reads come first in the projection; the usual name fields follow them.
  const reads = (title, languages, expected) => {
    const projection = previewProjection({ title, media: undefined, parts: [] }, languages);
    assert.ok(projection.startsWith(`"preview": {"title": coalesce(coalesce(${expected}), `), `${title}: ${projection}`);
  };
  reads('title.0.value', ['de', 'en'], titled('title', ['de', 'en'], 'title[0].value'));
  reads('title', ['de'], titled('title', ['de']));
  // Through a reference or a group, as any path is.
  reads('hero.title.2.value', [], `${titled('hero->title', [], 'hero->title[2].value')}, ${titled('hero.title', [], 'hero.title[2].value')}`);
  reads('title.de', [], `${titled('title->de', [])}, ${titled('title.de', [])}`);
  const media = previewProjection({ title: undefined, media: 'photos.0', parts: [] });
  assert.match(media, /"media": coalesce\(photos\[0\]\.asset->url\)/, 'a place in a list is never a reference to follow');
});

test('a path that is not plain field names is refused', () => {
  for (const title of ['name} | *[0', 'title.0.value]', 'title[0]', '0.value', 'title..value', 'title.-1.value', 'title.0x1', '']) {
    const bad = { title: title === '' ? undefined : title, media: title === '' ? 'a b' : undefined, parts: [] };
    assert.throws(() => previewProjection(bad), /plain field names/, title);
  }
});

test('a language that is not a language code never reaches a query', () => {
  for (const language of ['de"] | *[', 'de en', '', 'd', '*']) {
    assert.throws(() => translatedReads('title', [language]), /language code/, language);
    assert.throws(() => previewProjection(undefined, ['de', language]), /language code/, language);
    assert.throws(() => cellsProjection(['title'], [language]), /language code/, language);
  }
});

test('a table column reads a translated field, and a referenced document’s translated name, in the primary language', () => {
  assert.equal(cellsProjection([], ['de']), '');
  const field = '@["title"]';
  const reads = [`${field}->title`, `${field}->name`, field].flatMap((value) => [entryIn(value, 'de'), anyEntry(value), `${value}["de"]`, value]);
  assert.equal(cellsProjection(['title'], ['de']), `, "cells": {"title": coalesce(${reads.join(', ')})}`);
  assert.ok(cellsProjection(['a"b'], []).includes('@["a\\"b"]'), 'a column name is quoted, never read as a query');
});

test('rows read back as title, subtitle and an https picture', () => {
  const row = {
    preview: {
      title: 'Matt Smith',
      media: 'https://cdn.sanity.io/images/p/d/a.jpg',
      part1_campus: 'St. Amant',
      part0_jobTitle: 'Lead Pastor',
      part2_links: ['a', 'b'],
    },
  };
  assert.deepEqual(previewOf(row), {
    title: 'Matt Smith',
    subtitle: 'Lead Pastor · St. Amant · 2 links',
    imageURL: 'https://cdn.sanity.io/images/p/d/a.jpg',
  });
  const plain = previewOf({ preview: { title: 'A', media: 'http://x' } });
  assert.equal(plain.subtitle, undefined, 'no parts, no subtitle');
  assert.equal(plain.imageURL, undefined, 'only https pictures');
  assert.equal(previewOf({ preview: { part0_links: ['a'] } }).subtitle, '1 link');
});

test("a reference choice is titled by its own type's preview title, before the usual name fields", () => {
  // A site whose `title` is translated (a list of {language, value}) names it in its preview as the
  // Studio does, `title.0.value`: the choice then reads in the primary language, not as its id.
  const titleOf = (type) => ({ house: 'internalName', suite: 'title.0.value', room: 'owner.name' })[type];
  const selection = titleSelection(['house', 'suite', 'room', 'plain'], ['de'], titleOf);
  assert.equal(
    selection,
    `select(_type == "house" => coalesce(${titled('internalName', ['de'])}), ` +
      `_type == "suite" => coalesce(${titled('title', ['de'], 'title[0].value')}), ` +
      `_type == "room" => coalesce(${titled('owner->name', ['de'])}, ${titled('owner.name', ['de'])})), `,
    'a type with no preview title adds no case',
  );
  assert.equal(
    titleSelection(['plain'], [], () => undefined),
    '',
    'no preview title, nothing added',
  );
  assert.equal(
    titleSelection(['bad'], [], () => 'name} | *[0'),
    '',
    'a path that is not plain field names is never read',
  );
});
