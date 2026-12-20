// Goal: a Sanity site's translated fields are recognised from its own code and, where the code says nothing,
// from its documents — both stored shapes, with the site's languages in its order — and nothing that only
// resembles a translation is taken for one.
// Method: project folders are written to a temp directory with a real-looking `sanity.config.ts` (languages in
// place, in a constant, in another file, from a function) and schema files; the config and the schema are read
// from them. Documents shaped like stored ones (current plugin entries, version 4 entries, groups keyed by
// language, and mixed or invalid lists) are then typed with and without a schema.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { localizedArrayMember, pascalCase, sanityLocalization, NO_LOCALIZATION } = require('#dist/electron/content/sanityLocalization.js');
const { sanityDocumentSchema, sanityNamedTypes } = require('#dist/electron/content/sanitySchema.js');
const { documentFields, inferType } = require('#dist/electron/content/sanityFields.js');
const { shapeOf } = require('#dist/electron/content/sanitySite.js');
const { parseSanitySiteType } = require('#dist/shared/properties/sanitySite.js');

const LANGUAGES = [
  { id: 'de', title: 'Deutsch' },
  { id: 'en', title: 'English' },
];
const CONFIG = `import { defineConfig } from "sanity";
import { internationalizedArray } from "sanity-plugin-internationalized-array";
export default defineConfig({
  name: "default",
  projectId: "abc123",
  plugins: [
    structureTool(),
    // The languages every translated field is written in; the first is the primary one.
    internationalizedArray({
      languages: [
        { id: "de", title: "Deutsch" },
        { id: "en", title: "English" },
      ],
      defaultLanguages: ["de"],
      fieldTypes: ["string", "text", "blockContent", { name: "lead", type: "array", of: [{ type: "block" }] }, { name: "URL", type: "url" }],
    }),
  ],
});
`;
const SCHEMA = `import { defineField, defineType } from "sanity";
export const blockContent = defineType({ name: "blockContent", type: "array", of: [{ type: "block" }] });
export const localeString = defineType({
  name: "localeString", type: "object",
  fields: [{ name: "de", type: "string", title: "Deutsch" }, { name: "en", type: "string" }],
});
export const suite = defineType({
  name: "suite", type: "document",
  fields: [
    defineField({ name: "title", title: "Titel", type: "internationalizedArrayString", validation: (r) => r.required() }),
    defineField({ name: "summary", type: "internationalizedArrayText" }),
    defineField({ name: "body", type: "internationalizedArrayBlockContent" }),
    defineField({ name: "lead", type: "internationalizedArrayLead" }),
    defineField({ name: "odd", type: "internationalizedArrayMystery" }),
    defineField({ name: "bare", type: "internationalizedArrayArray" }),
    defineField({ name: "address", type: "internationalizedArrayUrl" }),
    defineField({ name: "entry", type: "internationalizedArrayStringValue" }),
    defineField({
      name: "claim", type: "object",
      fields: [{ name: "en", type: "text" }, { name: "de", type: "text" }],
    }),
    defineField({ name: "named", type: "localeString" }),
    defineField({ name: "place", type: "object", fields: [{ name: "lat", type: "number" }, { name: "lng", type: "number" }] }),
    defineField({ name: "mixed", type: "object", fields: [{ name: "de", type: "string" }, { name: "en", type: "number" }] }),
    defineField({ name: "single", type: "object", fields: [{ name: "de", type: "string" }] }),
    defineField({ name: "labelled", type: "object", fields: [{ name: "de", type: "string" }, { name: "en", type: "string" }, { name: "note", type: "string" }] }),
    defineField({ name: "distance", type: "object", fields: [{ name: "km", type: "number" }, { name: "mi", type: "number" }] }),
    defineField({ name: "price", type: "object", fields: [{ name: "de", type: "number" }, { name: "en", type: "number" }] }),
    defineField({ name: "link", type: "object", fields: [{ name: "to", type: "string" }, { name: "as", type: "string" }] }),
    defineField({ name: "other", type: "object", fields: [{ name: "fr", type: "string" }, { name: "es", type: "string" }] }),
    defineField({ name: "titled", type: "object", fields: [{ name: "it", type: "string", title: "Italiano" }, { name: "no", type: "string", title: "Norsk" }] }),
    defineField({ name: "german", type: "object", fields: [{ name: "de", type: "string", title: "Deutsch" }, { name: "en", type: "string", title: "Englisch" }, { name: "fr", type: "string", title: "Französisch" }] }),
    defineField({ name: "corners", type: "object", fields: [{ name: "tl", type: "string" }, { name: "tr", type: "string" }] }),
    defineField({ name: "inside", type: "object", fields: [{ name: "in", type: "string" }, { name: "fr", type: "string" }] }),
    defineField({ name: "turkish", type: "object", fields: [{ name: "tr", type: "string", title: "Türkçe" }, { name: "en", type: "string", title: "English" }] }),
    defineField({ name: "mistitled", type: "object", fields: [{ name: "fr", type: "string", title: "From" }, { name: "es", type: "string", title: "Estimate" }] }),
    defineField({
      name: "checked", type: "object",
      fields: [
        { name: "de", type: "string", validation: (r) => r.required().max(60) },
        { name: "en", type: "string" },
      ],
    }),
    defineField({
      name: "features", type: "array",
      of: [
        { type: "object", name: "feature", fields: [{ name: "de", type: "string" }, { name: "en", type: "string" }] },
        { type: "object", fields: [{ name: "de", type: "text" }, { name: "en", type: "text" }] },
        { type: "localeString" },
      ],
    }),
    defineField({ name: "plain", type: "string" }),
  ],
  preview: { select: { title: "title.0.value", subtitle: "summary", media: "photos.0" } },
});
`;

function project(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-sanity-languages-'));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}

function withProject(files, run) {
  const root = project(files);
  try {
    return run(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const typesOf = (root) => {
  const schema = sanityDocumentSchema(sanityNamedTypes(root), 'suite', new Map(), sanityLocalization(root));
  return Object.fromEntries(schema.fields.map((field) => [field.name, field.type]));
};
const text = { kind: 'string', options: [] };
const entry = (key, language, value) => ({ _key: key, _type: 'internationalizedArrayStringValue', language, value });

test('the plugin’s languages and field types are read from the config, in its order', () => {
  withProject({ 'sanity.config.ts': CONFIG }, (root) => {
    const read = sanityLocalization(root);
    assert.deepEqual(read.languages, LANGUAGES);
    assert.deepEqual([...read.fieldTypes.keys()], ['String', 'Text', 'BlockContent', 'Lead', 'Url']);
    assert.deepEqual(read.fieldTypes.get('BlockContent'), { kind: 'name', name: 'blockContent' });
    assert.equal(read.fieldTypes.get('Lead').kind, 'definition');
    assert.equal(read.languageIn, 'field', 'no version found: entries name their language in `language`');
  });
});

test('languages a constant names are read, here or in another file; languages from a function are not', () => {
  const named = CONFIG.replace(/languages: \[[^\]]*\],/s, 'languages: LANGUAGES,');
  assert.notEqual(named, CONFIG);
  const constant =
    'export const LANGUAGES = [{ id: "fr", title: "Français" }, { id: "it", title: "Italiano" }, { id: "fr", title: "twice" }, { id: "no good", title: "x" }] as const;\n';
  const expected = [
    { id: 'fr', title: 'Français' },
    { id: 'it', title: 'Italiano' },
  ];
  withProject({ 'sanity.config.ts': constant + named }, (root) => {
    assert.deepEqual(sanityLocalization(root).languages, expected, 'each language once; an id that is no code is left out');
  });
  withProject({ 'studio/sanity.config.ts': named, 'studio/languages.ts': constant }, (root) => {
    assert.deepEqual(sanityLocalization(root).languages, expected);
  });
  const shorthand = CONFIG.replace(/languages: \[[^\]]*\],/s, 'languages,');
  withProject({ 'sanity.config.ts': `const languages = [{ id: "nl", title: "Nederlands" }];\n${shorthand}` }, (root) => {
    assert.deepEqual(sanityLocalization(root).languages, [{ id: 'nl', title: 'Nederlands' }]);
  });
  const fetched = CONFIG.replace(/languages: \[[^\]]*\],/s, 'languages: (client) => client.fetch("*[_type == \\"language\\"]{id,title}"),');
  withProject({ 'sanity.config.ts': fetched }, (root) => {
    const read = sanityLocalization(root);
    assert.deepEqual(read.languages, [], 'only running the code would give them');
    assert.equal(read.fieldTypes.size, 5, 'the field types are still read');
  });
});

test('a project without the plugin has no languages; the document plugin’s list is read when it is the only one', () => {
  withProject({ 'sanity.config.ts': 'export default defineConfig({ plugins: [structureTool()] });' }, (root) => {
    assert.deepEqual(sanityLocalization(root), NO_LOCALIZATION);
  });
  const documents =
    'export default defineConfig({ plugins: [documentInternationalization({ supportedLanguages: [{ id: "es", title: "Español" }], schemaTypes: ["page"] })] });';
  withProject({ 'sanity.config.ts': documents }, (root) => {
    assert.deepEqual(sanityLocalization(root).languages, [{ id: 'es', title: 'Español' }]);
  });
});

test('one file says it all: `sanity.config.*` before any other, then the nearest to the root', () => {
  const other = CONFIG.replace('{ id: "de", title: "Deutsch" },', '{ id: "fr", title: "Français" },').replace('"string", "text",', '"number",');
  const pkg = (range) => JSON.stringify({ dependencies: { 'sanity-plugin-internationalized-array': range } });
  // A second Studio and a helper that also calls the plugin: languages, field types and version all come from one.
  const files = {
    'studio/sanity.config.ts': CONFIG,
    'studio/package.json': pkg('^5.0.0'),
    'apps/admin/studio/sanity.config.ts': other,
    'apps/admin/studio/package.json': pkg('^4.0.0'),
    'a/plugins.ts': other,
  };
  withProject(files, (root) => {
    const read = sanityLocalization(root);
    assert.deepEqual(read.languages, LANGUAGES);
    assert.equal(read.fieldTypes.has('String'), true);
    assert.equal(read.fieldTypes.has('Number'), false, 'not the other Studio’s field types');
    assert.equal(read.languageIn, 'field', 'nor its plugin version');
  });
  withProject({ 'a/plugins.ts': other, 'studio/deep/config.ts': CONFIG }, (root) => {
    assert.equal(sanityLocalization(root).languages[0].id, 'fr', 'with no `sanity.config.*`, the file nearest the root');
  });
});

test('an answer is kept while the files it was read from are unchanged, and read again once one changes', () => {
  const pkg = (range) => JSON.stringify({ dependencies: { 'sanity-plugin-internationalized-array': range } });
  withProject({ 'studio/sanity.config.ts': CONFIG, 'studio/package.json': pkg('^5.0.0') }, (root) => {
    const first = sanityLocalization(root);
    assert.equal(sanityLocalization(root), first, 'the same answer, not a second walk of the project');
    // A file elsewhere in the project is not what the answer was read from.
    fs.writeFileSync(path.join(root, 'studio/other.ts'), 'export const x = 1;');
    assert.equal(sanityLocalization(root), first);
    fs.writeFileSync(
      path.join(root, 'studio/sanity.config.ts'),
      CONFIG.replace('{ id: "en", title: "English" },', '{ id: "en", title: "English" }, { id: "it", title: "Italiano" },'),
    );
    const edited = sanityLocalization(root);
    assert.deepEqual(
      edited.languages.map((language) => language.id),
      ['de', 'en', 'it'],
      'an edited config is read again',
    );
    fs.writeFileSync(path.join(root, 'studio/package.json'), pkg('^4.2.0'));
    assert.equal(sanityLocalization(root).languageIn, 'key', 'so is a changed plugin version');
    fs.rmSync(path.join(root, 'studio/sanity.config.ts'));
    assert.deepEqual(sanityLocalization(root), NO_LOCALIZATION, 'and a config that is gone');
  });
  // The answer came from a helper file; a real config added later must win, though nothing it was read from changed.
  withProject({ 'lib/plugins.ts': CONFIG }, (root) => {
    assert.deepEqual(sanityLocalization(root).languages, LANGUAGES);
    fs.mkdirSync(path.join(root, 'studio'));
    fs.writeFileSync(path.join(root, 'studio/sanity.config.ts'), CONFIG.replace('{ id: "de", title: "Deutsch" },', '{ id: "nl", title: "Nederlands" },'));
    assert.equal(sanityLocalization(root).languages[0].id, 'nl', 'a config that appears where a Studio’s config lives is seen');
    fs.writeFileSync(path.join(root, 'sanity.config.mjs'), CONFIG.replace('{ id: "de", title: "Deutsch" },', '{ id: "es", title: "Español" },'));
    assert.equal(sanityLocalization(root).languages[0].id, 'es', 'and one at the root, nearer still');
  });
  withProject({ 'sanity.config.ts': 'export default defineConfig({ plugins: [] });' }, (root) => {
    assert.deepEqual(sanityLocalization(root), NO_LOCALIZATION);
    fs.writeFileSync(path.join(root, 'sanity.config.ts'), CONFIG);
    assert.deepEqual(sanityLocalization(root).languages, LANGUAGES, 'a project that had no plugin is read afresh, so adding it is seen');
  });
});

test('the plugin version the project asks for says where a new entry names its language', () => {
  const pkg = (range) => JSON.stringify({ dependencies: { 'sanity-plugin-internationalized-array': range } });
  for (const [range, expected] of [
    ['^5.1.0', 'field'],
    ['5.0.0', 'field'],
    ['^4.0.1', 'key'],
    ['~3.2.0', 'key'],
    ['latest', 'field'],
  ]) {
    withProject({ 'studio/sanity.config.ts': CONFIG, 'studio/package.json': pkg(range) }, (root) => {
      assert.equal(sanityLocalization(root).languageIn, expected, range);
    });
  }
  withProject({ 'studio/sanity.config.ts': CONFIG, 'package.json': pkg('^4.0.0'), 'studio/package.json': '{ not json' }, (root) => {
    assert.equal(sanityLocalization(root).languageIn, 'key', 'a broken file is passed over for the one above it');
  });
});

test('names: the plugin’s list type, never its entry type or anything else', () => {
  assert.deepEqual(localizedArrayMember('internationalizedArrayString', NO_LOCALIZATION), { pascal: 'String', valueType: 'internationalizedArrayStringValue' });
  assert.equal(localizedArrayMember('internationalizedArrayStringValue', NO_LOCALIZATION), undefined, 'an entry, not a list');
  assert.equal(localizedArrayMember('internationalizedArray', NO_LOCALIZATION), undefined);
  assert.equal(localizedArrayMember('internationalizedArraystring', NO_LOCALIZATION), undefined);
  assert.equal(localizedArrayMember('myInternationalizedArrayString', NO_LOCALIZATION), undefined);
  const valued = { ...NO_LOCALIZATION, fieldTypes: new Map([['SeoValue', { kind: 'name', name: 'seoValue' }]]) };
  assert.deepEqual(
    localizedArrayMember('internationalizedArraySeoValue', valued)?.valueType,
    'internationalizedArraySeoValueValue',
    'a field type the site really names so',
  );
  assert.equal(pascalCase('block-content'), 'BlockContent');
  assert.equal(pascalCase('blockContent'), 'BlockContent');
  assert.equal(pascalCase('seo_title'), 'SeoTitle');
  // As lodash's upperFirst(camelCase(name)) says them: an acronym keeps only its first capital.
  assert.equal(pascalCase('URL'), 'Url');
  assert.equal(pascalCase('seoURL'), 'SeoUrl');
  assert.equal(pascalCase('HTMLBlock'), 'HtmlBlock');
  assert.equal(pascalCase('h1Title'), 'H1Title');
  assert.equal(pascalCase('string'), 'String');
  assert.equal(pascalCase('--'), '');
});

test('schema: the plugin’s types are translated fields of the right inner kind', () => {
  withProject({ 'sanity.config.ts': CONFIG, 'schemas/suite.ts': SCHEMA }, (root) => {
    const types = typesOf(root);
    const storage = (name) => ({ shape: 'array', valueType: `internationalizedArray${name}Value`, languageIn: 'field' });
    assert.deepEqual(types.title, { kind: 'localized', storage: storage('String'), languages: LANGUAGES, of: text });
    assert.deepEqual(types.summary, { kind: 'localized', storage: storage('Text'), languages: LANGUAGES, of: { kind: 'text', options: [] } });
    assert.deepEqual(types.body.of, { kind: 'richText' }, 'a named inner type resolves through the project’s schema');
    assert.deepEqual(types.lead.of, { kind: 'richText' }, 'a field type defined in the config');
    assert.equal(types.odd.kind, 'localized');
    assert.equal(types.odd.unsettled, true, 'an inner type the code does not settle is left open, for the value to settle');
    assert.equal(types.bare.unsettled, true, 'a bare list says nothing about what it holds');
    assert.equal(types.title.unsettled, undefined);
    assert.equal(types.address.kind, 'localized');
    assert.deepEqual(types.address.of, { kind: 'url', options: [] }, 'the plugin names `URL` as `Url`, as lodash does');
    assert.equal(types.entry, undefined, 'the entry type is not a translated field');
    assert.deepEqual(types.plain, text);
  });
});

test('schema: a group of nothing but languages is a translated field; any other group stays a group', () => {
  withProject({ 'sanity.config.ts': CONFIG, 'schemas/suite.ts': SCHEMA }, (root) => {
    const types = typesOf(root);
    assert.deepEqual(
      types.claim,
      { kind: 'localized', storage: { shape: 'object' }, languages: LANGUAGES, of: { kind: 'text', options: [] } },
      'the site’s order, not the schema’s',
    );
    assert.deepEqual(types.named, { kind: 'localized', storage: { shape: 'object', typeName: 'localeString' }, languages: LANGUAGES, of: text });
    assert.deepEqual(
      types.checked.languageChecks,
      [
        {
          language: 'de',
          required: true,
          rules: [
            { level: 'error', kind: 'required' },
            { level: 'error', kind: 'max', limit: 60 },
          ],
        },
        { language: 'en', required: false, rules: [] },
      ],
      'what the schema asks of one language is carried to that language',
    );
    assert.equal(types.claim.languageChecks, undefined, 'no language asked anything, nothing carried');
    assert.equal(types.title.languageChecks, undefined, 'a check on the plugin’s list is on the list, and stays on the field');
    assert.deepEqual(
      types.features.of.map((member) => [member.kind, member.storage]),
      [
        ['localized', { shape: 'object', typeName: 'feature' }],
        ['localized', { shape: 'object', typeName: 'object' }],
        ['localized', { shape: 'object', typeName: 'localeString' }],
      ],
      'a translated group declared in a list is stored under its own name, as any group declared there is',
    );
    assert.deepEqual(types.claim.storage, { shape: 'object' }, 'one that is a field of its own carries no type name');
    // With the site's languages known, no other key is ever guessed to be one.
    for (const name of ['place', 'mixed', 'single', 'labelled', 'distance', 'link', 'other', 'titled', 'mistitled', 'corners', 'inside', 'turkish']) {
      assert.equal(types[name].kind, 'object', name);
    }
    assert.equal(types.price.kind, 'localized', 'keys the site lists as its languages are believed for numbers too');
  });
  // With no config, codes the platform knows are languages, in the schema's own order and with no names.
  withProject({ 'schemas/suite.ts': SCHEMA }, (root) => {
    const types = typesOf(root);
    assert.deepEqual(types.claim.languages, [
      { id: 'en', title: '' },
      { id: 'de', title: '' },
    ]);
    assert.deepEqual(types.title.languages, [], 'the plugin’s type is known by name; its languages come from the value');
    assert.equal(types.place.kind, 'object');
    assert.equal(types.price.kind, 'object', 'with no config, short keys over numbers are not taken for languages');
    assert.equal(types.distance.kind, 'object');
    assert.equal(types.link.kind, 'object', '`to` and `as` are a link, not Tongan and Assamese');
    assert.equal(types.other.kind, 'localized', 'codes that can hardly be anything else');
    assert.equal(types.named.kind, 'localized', 'one key titled as its language, the other untitled and unmistakable');
    assert.deepEqual(types.titled.languages, [
      { id: 'it', title: '' },
      { id: 'no', title: '' },
    ]);
    assert.equal(types.mistitled.kind, 'object', 'titles that name no language');
    assert.equal(types.german.kind, 'localized', 'titles in the language of the key beside them: a German site calls `en` Englisch');
    assert.equal(types.corners.kind, 'object', 'top-left and top-right, not Filipino and Turkish');
    assert.equal(types.inside.kind, 'object', '`in` is a word, though the platform still reads it as Indonesian');
    assert.equal(types.turkish.kind, 'localized', 'titled as the languages they are, a code that is also an abbreviation is one');
  });
});

test('schema: the preview keeps a path into a translated title, and a picture’s place in a list', () => {
  withProject({ 'sanity.config.ts': CONFIG, 'schemas/suite.ts': SCHEMA }, (root) => {
    const schema = sanityDocumentSchema(sanityNamedTypes(root), 'suite', new Map(), sanityLocalization(root));
    assert.deepEqual(schema.preview, { title: 'title.0.value', media: 'photos.0', parts: [{ key: 'subtitle', path: 'summary' }] });
    assert.deepEqual(schema.languages, LANGUAGES);
  });
});

test('documents: values sit in their translated fields; an unsettled inner type takes the value’s', () => {
  withProject({ 'sanity.config.ts': CONFIG, 'schemas/suite.ts': SCHEMA }, (root) => {
    const schema = sanityDocumentSchema(sanityNamedTypes(root), 'suite', new Map(), sanityLocalization(root));
    const blocks = [{ _type: 'block', _key: 'b', children: [] }];
    const document = {
      _id: 'a',
      _type: 'suite',
      title: [entry('k1', 'de', 'Seeblick')],
      odd: [{ _key: 'k', _type: 'internationalizedArrayMysteryValue', language: 'de', value: blocks }],
    };
    const fields = Object.fromEntries(documentFields(document, schema).map((field) => [field.name, field]));
    assert.deepEqual(fields.title.value, document.title);
    assert.equal(fields.title.type.kind, 'localized');
    assert.deepEqual(fields.odd.type.of, { kind: 'richText' }, 'the value says what a language holds');
    assert.equal(fields.odd.type.unsettled, undefined, 'and the field is settled');
    const empty = Object.fromEntries(documentFields({ _id: 'b', _type: 'suite' }, schema).map((field) => [field.name, field]));
    assert.equal(empty.odd.type.unsettled, true, 'with no value it stays open, and the panel offers no editor to write the wrong kind with');
  });
});

test('values alone: the plugin’s list is a translated field, by `language` or a version 4 `_key`', () => {
  const current = inferType([entry('k1', 'en', 'Hello'), entry('k2', 'de', 'Hallo')], LANGUAGES);
  assert.deepEqual(current, {
    kind: 'localized',
    storage: { shape: 'array', valueType: 'internationalizedArrayStringValue', languageIn: 'field' },
    languages: LANGUAGES,
    of: text,
  });
  const version4 = inferType([
    { _key: 'fr', _type: 'internationalizedArrayTextValue', value: 'Une longue\nphrase' },
    { _key: 'de', _type: 'internationalizedArrayTextValue', value: 'Ein Satz' },
  ]);
  assert.deepEqual(version4.storage, { shape: 'array', valueType: 'internationalizedArrayTextValue', languageIn: 'key' });
  assert.deepEqual(version4.languages, [
    { id: 'fr', title: '' },
    { id: 'de', title: '' },
  ]);
  assert.equal(version4.of.kind, 'text');
  const rich = inferType([{ _key: 'k', _type: 'internationalizedArrayBodyValue', language: 'de', value: [{ _type: 'block', _key: 'b', children: [] }] }]);
  assert.deepEqual(rich.of, { kind: 'richText' });
  const extra = inferType([entry('k', 'fr', 'Salut')], LANGUAGES);
  assert.deepEqual(
    extra.languages.map((language) => language.id),
    ['de', 'en', 'fr'],
    'the site’s languages, then one only the value holds',
  );
});

test('values alone: lists that are almost translations stay lists', () => {
  const kinds = (value) => inferType(value, LANGUAGES).kind;
  assert.equal(kinds([entry('k1', 'de', 'a'), 'loose']), 'array', 'mixed with text');
  assert.equal(kinds([entry('k1', 'de', 'a'), { _key: 'k2', _type: 'cta', label: 'b' }]), 'array', 'mixed with another type');
  assert.equal(kinds([{ _key: 'k1', _type: 'internationalizedArrayStringValue', value: 'a' }]), 'array', 'a random key and no language');
  assert.equal(
    kinds([
      { _key: 'k1', language: 'de', value: 'a' },
      { _key: 'k2', language: 'en', value: 'b' },
    ]),
    'localized',
    'entries a script wrote without a type',
  );
  assert.equal(kinds([{ _key: 'k1', language: 'de', value: 'a', icon: 'x' }]), 'array', 'more than language and value is some other item');
  assert.equal(kinds([{ _key: 'de', _type: 'stat', language: 'de', value: '12' }]), 'array', 'not the plugin’s entry type');
  assert.equal(kinds([]), 'array');
  assert.equal(kinds([{ _type: 'block', _key: 'b', children: [] }]), 'richText');
});

test('values alone: a group keyed by nothing but languages is a translated field; any other group is a group', () => {
  assert.deepEqual(inferType({ en: 'Hello', de: 'Hallo' }, LANGUAGES), { kind: 'localized', storage: { shape: 'object' }, languages: LANGUAGES, of: text });
  assert.deepEqual(inferType({ _type: 'localeString', de: 'Hallo', en: 'Hello' }, LANGUAGES).storage, { shape: 'object', typeName: 'localeString' });
  assert.equal(inferType({ fr: 'Salut', es: 'Hola' }).kind, 'localized', 'codes that can hardly be anything else, with no config');
  assert.equal(inferType({ fr: 'Salut', it: 'Ciao' }).kind, 'object', '`it` is a word too');
  assert.equal(inferType({ to: '/a', as: 'button' }).kind, 'object', 'a link');
  assert.equal(inferType({ _type: 'link', to: '/a', as: 'button' }).kind, 'object');
  assert.equal(inferType({ id: 'x', no: 'y' }).kind, 'object');
  assert.equal(inferType({ tl: 'a', tr: 'b' }).kind, 'object', 'corners');
  assert.equal(inferType({ in: 'a', fr: 'b' }).kind, 'object');
  assert.equal(inferType({ km: 'zwölf', mi: 'seven' }).kind, 'object', 'units, even over words');
  assert.equal(inferType({ de: 'Hallo', fr: 'Salut' }, LANGUAGES).kind, 'object', 'a key the site does not list is not guessed');
  assert.equal(inferType({ de: 'Hallo' }, LANGUAGES).kind, 'object', 'one key alone');
  assert.equal(inferType({ de: 'Hallo', en: 12 }, LANGUAGES).kind, 'object', 'two kinds of value');
  assert.equal(inferType({ de: 'Hallo', en: 'Hello', note: 'x' }, LANGUAGES).kind, 'object', 'a key that is no language');
  assert.equal(inferType({ lat: 1, lng: 2 }).kind, 'object');
  assert.equal(inferType({ km: 12, mi: 7.5 }).kind, 'object', 'units, not Khmer and Māori');
  assert.equal(inferType({ de: 12, en: 14 }, LANGUAGES).kind, 'localized', 'the site’s own languages are believed for numbers too');
  assert.equal(inferType({ de: 'Kurz', en: 'A long text\nover two lines' }, LANGUAGES).kind, 'localized', 'a short line and a long text are both text');
  assert.equal(inferType({ _type: 'slug', current: 'a' }).kind, 'slug');
  assert.equal(inferType({ _type: 'reference', _ref: 'x' }).kind, 'reference');
  const nested = inferType({ items: [{ _key: 'i', _type: 'card', title: [entry('k', 'de', 'Karte')] }] }, LANGUAGES);
  assert.equal(nested.fields[0].type.of[0].fields[0].type.kind, 'localized', 'a translated field inside a list item is found too');
});

test('the site outline carries a translated field’s languages and inner kind across its boundary', () => {
  const inner = { kind: 'object', name: 'seo', fields: [{ name: 'title', title: '', description: '', required: false, rules: [], type: text }] };
  const type = { kind: 'localized', storage: { shape: 'object' }, languages: LANGUAGES, of: inner };
  const shape = shapeOf(type);
  assert.deepEqual(shape, { ...type, of: { kind: 'object', name: 'seo', fields: [] } }, 'what one language holds is reduced to its kind');
  const listed = {
    name: 'suite',
    title: '',
    icon: undefined,
    fields: [{ name: 'title', title: '', required: false, type: shape }],
    fieldsInCode: { kind: 'none' },
  };
  assert.deepEqual(parseSanitySiteType(JSON.parse(JSON.stringify(listed))).fields[0].type, shape);
  const nested = { ...listed, fields: [{ name: 'title', title: '', required: false, type: { ...shape, of: shape } }] };
  assert.throws(() => parseSanitySiteType(nested), /cannot hold a translated field/);
});
