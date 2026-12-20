// Goal: a component instance's props are presented as Webflow's component properties panel presents them, read only
// from what the component's author wrote (src/features/props/propPresentation.ts, shared/properties/propTags.ts,
// src/features/props/localizedLink.ts, src/features/componentProperties/settingTags.ts):
//   - `@label:<lang>` / `@group:<lang>` name a prop and its section in the interface's language, `@label` / `@group`
//     are the fallback, and an untagged prop is its code name in words (`buttonHref` → "Button Href");
//   - the sections keep the interface's order, the props no group names come last;
//   - `@hidden` leaves a prop off the instance, and so does a `locale`/`lang` prop whose default is read from the
//     request (`getLocaleFromUrl(Astro.url)`, `Astro.currentLocale`) until the instance sets it;
//   - a link's "Open in" is read from a sibling prop (`<name>Target`, `target`, `newTab`), and only then;
//   - `show*` switches say Visible / Hidden, every other Yes / No;
//   - a localized page link (`localizedPath("/apartments", locale)`) is read as that page, and picking another page
//     rewrites the literal path alone;
//   - the Component Properties editor keeps every language's label and section when it edits one, and the tooltip
//     never shows the tags.
//
// Method: the modules are bundled with esbuild and called on schemas the real prop scanner
// (electron/parse/astroPropSchema.ts) reads from two fixtures modelled on a real multilingual site's section
// components: a call-to-action section (text, images, a button link, an appearance choice) and a features section
// whose texts default to translations in the request's language.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, before } = require('node:test');
const { repoPath } = require('../../helpers/sources.js');

const CTA_SECTION = `---
interface Props {
  /**
   * The large heading. Allows simple markup (<br>, &nbsp;).
   * @label:de Überschrift
   * @group Content
   * @group:de Inhalt
   */
  heading?: string;
  /**
   * The paragraph beside the heading.
   * @label:de Unterzeile
   * @group Content
   * @group:de Inhalt
   */
  subheading?: string;
  /**
   * Second block: the image (src, srcset, alt).
   * @label:de Block 2: Bild
   * @group Media
   * @group:de Medien
   */
  storyImage?: { src: string; srcset?: string; alt?: string };
  /**
   * The button's words.
   * @label:de Knopf-Text
   * @group Link
   * @group:de Link
   */
  buttonLabel?: string;
  /**
   * Where the button goes. Without one it is a button that does nothing.
   * @label:de Knopf-Ziel
   * @group Link
   * @group:de Link
   * @format link
   */
  buttonHref?: string;
  /**
   * The section's color scheme.
   * @label:de Farbschema
   * @group Appearance
   * @group:de Darstellung
   */
  colorMode?: "base" | "dark";
  /** Whether the brand line shows. */
  showBrandLine?: boolean;
  /**
   * The heading's level. The look stays the same.
   * @label:de Überschriften-Ebene
   * @group Behavior
   * @group:de Verhalten
   */
  headingLevel?: "h1" | "h2";
}
const {
  colorMode = "base",
  headingLevel = "h2",
  heading = "Your moment starts here",
  subheading = "Lorem ipsum dolor sit amet.",
  buttonLabel = "Button",
  buttonHref,
  showBrandLine = true,
  storyImage = { src: "/images/placeholder.svg", alt: "" },
} = Astro.props;
---
<section></section>
`;

const FEATURES_SECTION = `---
import { getLocaleFromUrl, type Locale } from "../../i18n/utils";
import { t } from "../../i18n/ui";
interface Props {
  /**
   * First line of the heading. Default: the translation «features.line1».
   * @label:de Überschrift Zeile 1
   * @group Content
   * @group:de Inhalt
   */
  headingTop?: string;
  /**
   * The section's color scheme.
   * @label:de Farbschema
   * @group Appearance
   * @group:de Darstellung
   */
  colorMode?: "base" | "dark";
  /**
   * The language of the texts. Without one, the page's language (from the address).
   * @label:de Sprache
   * @group Behavior
   * @group:de Verhalten
   */
  locale?: Locale;
}
const {
  locale = getLocaleFromUrl(Astro.url),
  colorMode = "base",
  headingTop = t("features.line1", locale),
} = Astro.props;
---
<section></section>
`;

let presentation;
let tags;
let links;
let settings;
let parsePropSchema;

before(async () => {
  const esbuild = require('esbuild');
  const directory = repoPath('node_modules/.stacki-test/component-prop-presentation');
  fs.mkdirSync(directory, { recursive: true });
  const bundle = async (entry, name, format) => {
    const out = path.join(directory, name);
    await esbuild.build({
      entryPoints: [repoPath(entry)],
      outfile: out,
      bundle: true,
      format,
      platform: 'node',
      packages: 'external',
      loader: { '.css': 'empty' },
      logLevel: 'silent',
    });
    return out;
  };
  const load = async (entry, name) => import(`${pathToFileURL(await bundle(entry, name, 'esm')).href}?v=${Date.now()}`);
  presentation = await load('src/features/props/propPresentation.ts', 'presentation.mjs');
  tags = await load('shared/properties/propTags.ts', 'tags.mjs');
  links = await load('src/features/props/localizedLink.ts', 'links.mjs');
  settings = await load('src/features/componentProperties/settingTags.ts', 'settings.mjs');
  ({ parsePropSchema } = require(await bundle('electron/parse/astroPropSchema.ts', 'schema.cjs', 'cjs')));
});

const names = (fields) => fields.map((field) => field.name);
const sectionsOf = (schema, language, values = {}) =>
  presentation.propSections(presentation.listedProps(schema, values), language).map((section) => ({
    title: section.title,
    labels: section.fields.map((field) => presentation.propLabel(field, language)),
  }));

test('the tags: a label and a section per language, the untagged one as fallback, @hidden, and tags that are not them', () => {
  const read = tags.readPropTags('The heading.\n@label Heading\n@label:de Überschrift\n@label:pt-BR Título\n@group Content\n@group:de Inhalt\n@hidden');
  assert.equal(read.label, 'Heading');
  assert.deepEqual(read.labels, { de: 'Überschrift', 'pt-br': 'Título' });
  assert.equal(read.group, 'Content');
  assert.deepEqual(read.groups, { de: 'Inhalt' });
  assert.equal(read.hidden, true);
  // The scanner hands the doc over on one line: each tag still ends where the next begins.
  const flat = tags.readPropTags('Where it goes. @label:de Knopf-Ziel @group Link @group:de Link @format link');
  assert.deepEqual(flat.labels, { de: 'Knopf-Ziel' });
  assert.equal(flat.group, 'Link');
  assert.equal(flat.format, 'link');
  // Look-alikes are not tags: `@labels`, `@hiddenField`, `@label:` with no language, and an email address.
  const none = tags.readPropTags('See @labels and @hiddenField, @label: nothing, mail me@label.de');
  assert.equal(none.label, undefined);
  assert.deepEqual(none.labels, {});
  assert.equal(none.hidden, false);
  // The first name a language is given stands; an empty one is none.
  assert.deepEqual(tags.readPropTags('@label:de Eins\n@label:de Zwei\n@label:fr ').labels, { de: 'Eins' });
  // The tooltip shows the author's words, never the tags.
  assert.equal(tags.withoutSettingTags('The heading.\n@label:de Überschrift\n@group Content\n@group:de Inhalt\n@hidden').trim(), 'The heading.');
});

test('a label is found for the interface language: its own, its base language, a regional sibling, the fallback', () => {
  const named = { de: 'Titel', 'pt-br': 'Título' };
  assert.equal(tags.localizedTagName(named, 'de', 'Heading'), 'Titel');
  assert.equal(tags.localizedTagName(named, 'de-CH', 'Heading'), 'Titel');
  assert.equal(tags.localizedTagName(named, 'pt-BR', 'Heading'), 'Título');
  assert.equal(tags.localizedTagName(named, 'ptBR', 'Heading'), 'Título');
  assert.equal(tags.localizedTagName(named, 'pt', 'Heading'), 'Título');
  assert.equal(tags.localizedTagName(named, 'en', 'Heading'), 'Heading');
  assert.equal(tags.localizedTagName(named, 'en', undefined), undefined);
});

test('an untagged prop goes by its code name in words', () => {
  assert.equal(presentation.humanizedPropName('buttonHref'), 'Button Href');
  assert.equal(presentation.humanizedPropName('heading'), 'Heading');
  assert.equal(presentation.humanizedPropName('aria-label'), 'Aria Label');
  assert.equal(presentation.humanizedPropName('imageURL2x'), 'Image URL 2x');
  assert.equal(presentation.humanizedPropName('show_brand_line'), 'Show Brand Line');
  assert.equal(presentation.humanizedPropName('$$'), '$$');
  assert.equal(presentation.propLabel({ name: 'buttonHref', doc: '@label Button link' }, 'de'), 'Button link');
  assert.equal(presentation.propLabel({ name: 'buttonHref', doc: undefined }, 'de'), 'Button Href');
});

test('the call-to-action section: sections in the interface order, named in German, ungrouped props last', () => {
  const schema = parsePropSchema(CTA_SECTION);
  assert.deepEqual(sectionsOf(schema, 'de'), [
    { title: 'Inhalt', labels: ['Überschrift', 'Unterzeile'] },
    { title: 'Medien', labels: ['Block 2: Bild'] },
    { title: 'Link', labels: ['Knopf-Text', 'Knopf-Ziel'] },
    { title: 'Darstellung', labels: ['Farbschema'] },
    { title: 'Verhalten', labels: ['Überschriften-Ebene'] },
    { title: undefined, labels: ['Show Brand Line'] },
  ]);
  // In English the untagged section names stand, and the labels fall back to the code names in words.
  assert.deepEqual(
    sectionsOf(schema, 'en').map((section) => section.title),
    ['Content', 'Media', 'Link', 'Appearance', 'Behavior', undefined],
  );
  assert.deepEqual(sectionsOf(schema, 'en')[2].labels, ['Button Label', 'Button Href']);
  // A section's key is its untagged name, whatever language names it, so its open state survives a language switch.
  assert.deepEqual(
    presentation.propSections(schema, 'de').map((section) => section.key),
    ['Content', 'Media', 'Link', 'Appearance', 'Behavior', ''],
  );
});

test('a component that names no group is one untitled section, as it always was', () => {
  const schema = [
    { name: 'title', type: 'string' },
    { name: 'href', type: 'string' },
  ];
  const sections = presentation.propSections(schema, 'en');
  assert.equal(sections.length, 1);
  assert.equal(sections[0].title, undefined);
  assert.deepEqual(names(sections[0].fields), ['title', 'href']);
});

test('@hidden props and a request-derived language prop are left off the instance; a set one shows', () => {
  const features = parsePropSchema(FEATURES_SECTION);
  const locale = features.find((field) => field.name === 'locale');
  assert.equal(presentation.isHiddenProp(locale, undefined), true, 'getLocaleFromUrl(Astro.url) is the request language');
  assert.equal(presentation.isHiddenProp(locale, { type: 'string', value: 'en' }), false, 'a language the instance sets shows, so it can be reset');
  // The empty Verhalten section is not drawn at all.
  assert.deepEqual(
    sectionsOf(features, 'de').map((section) => section.title),
    ['Inhalt', 'Darstellung'],
  );
  assert.deepEqual(
    sectionsOf(features, 'de', { locale: { type: 'string', value: 'en' } }).map((section) => section.title),
    ['Inhalt', 'Darstellung', 'Verhalten'],
  );
  const language = (name, value) => ({ name, type: 'string', default: value, defaultExpr: true });
  assert.equal(presentation.isHiddenProp(language('lang', 'Astro.currentLocale'), undefined), true);
  assert.equal(presentation.isHiddenProp(language('locale', 'Astro.currentLocale ?? "de"'), undefined), true);
  // A fixed language is the author's choice and stays listed; so does any other prop with a request default.
  assert.equal(presentation.isHiddenProp(language('locale', '"de"'), undefined), false);
  assert.equal(presentation.isHiddenProp({ name: 'locale', type: 'string', default: 'de' }, undefined), false);
  assert.equal(presentation.isHiddenProp(language('region', 'Astro.currentLocale'), undefined), false);
  assert.equal(presentation.isHiddenProp({ name: 'tracking', type: 'string', doc: 'Internal. @hidden' }, { type: 'string', value: 'x' }), true);
});

test('"Open in" is read from a sibling prop only, and written as that prop keeps it', () => {
  const href = { name: 'buttonHref', type: 'string', format: 'link' };
  const cta = parsePropSchema(CTA_SECTION);
  assert.equal(
    presentation.openInPropOf(
      cta.find((field) => field.name === 'buttonHref'),
      cta,
    ),
    undefined,
    'no sibling, no Open in',
  );
  const target = { name: 'buttonTarget', type: 'enum', default: '_self' };
  const withTarget = [href, target];
  const prop = presentation.openInPropOf(href, withTarget);
  assert.deepEqual(prop, { name: 'buttonTarget', kind: 'target', defaultNewTab: false });
  assert.equal(presentation.opensInNewTab(prop, undefined), false);
  assert.equal(presentation.opensInNewTab(prop, { type: 'string', value: '_blank' }), true);
  assert.equal(presentation.opensInNewTab(prop, { type: 'expr', value: 'someTarget' }), undefined, 'code is not guessed');
  assert.deepEqual(presentation.openInValue(prop, { newTab: true }), { type: 'string', value: '_blank' });
  assert.equal(presentation.openInValue(prop, { newTab: false }), undefined, 'the default is written as nothing');
  // The sibling is drawn inside the link field, not as a row of its own; one holding code stays a row.
  assert.deepEqual(names(presentation.listedProps(withTarget, {})), ['buttonHref']);
  assert.deepEqual(names(presentation.listedProps(withTarget, { buttonTarget: { type: 'expr', value: 'pick()' } })), ['buttonHref', 'buttonTarget']);
  // A switch keeps it as a yes/no; a bare `newTab` belongs to a component's only link.
  const only = [
    { name: 'href', type: 'string' },
    { name: 'newTab', type: 'boolean' },
  ];
  assert.deepEqual(presentation.openInPropOf(only[0], only), { name: 'newTab', kind: 'switch', defaultNewTab: false });
  assert.deepEqual(presentation.openInValue({ name: 'newTab', kind: 'switch', defaultNewTab: false }, { newTab: true }), { type: 'expr', value: 'true' });
  const two = [...only, { name: 'secondaryHref', type: 'string' }];
  assert.equal(presentation.openInPropOf(two[0], two), undefined, 'with two links a bare newTab belongs to neither');
});

test('a show… switch says Visible / Hidden, every other Yes / No', () => {
  assert.equal(presentation.switchWording('showBrandLine'), 'visibility');
  assert.equal(presentation.switchWording('show'), 'visibility');
  assert.equal(presentation.switchWording('show_icon'), 'visibility');
  assert.equal(presentation.switchWording('showcase'), 'yesNo');
  assert.equal(presentation.switchWording('disabled'), 'yesNo');
});

test('a localized page link is read as its page, and picking another page rewrites only the literal path', () => {
  const code = 'localizedPath("/apartments", locale)';
  assert.deepEqual(links.readLocalizedLink(code), { helper: 'localizedPath', path: '/apartments', language: 'locale' });
  assert.equal(links.withLocalizedPath(code, '/about'), 'localizedPath("/about", locale)');
  assert.equal(links.withLocalizedPath("localizedPath( '/apartments' ,  Astro.currentLocale )", '/about'), "localizedPath( '/about' ,  Astro.currentLocale )");
  // Not a page link: no path, no language, a template literal with holes, or a path the quotes cannot hold.
  assert.equal(links.readLocalizedLink('localizedPath("apartments", locale)'), undefined);
  assert.equal(links.readLocalizedLink('localizedPath("/apartments")'), undefined);
  assert.equal(links.readLocalizedLink('`/${locale}/apartments`'), undefined);
  assert.equal(links.withLocalizedPath(code, '/it"s'), undefined);
  // The page menu lists each page once, by its path without the language part.
  const page = (route, name) => ({ path: `/site/src/pages/${name}`, name, route, title: undefined });
  const options = links.localizedPageOptions(
    [
      page('/[...lang]', '[...lang]/index.astro'),
      page('/[...lang]/apartments', '[...lang]/apartments.astro'),
      page('/en/apartments', 'en/apartments.astro'),
      page('/[...lang]/apartment/[slug]', '[...lang]/apartment/[slug].astro'),
    ],
    undefined,
    { names: {}, locales: { folders: ['de', 'en'] } },
  );
  assert.deepEqual(
    options.map((option) => option.value),
    ['/', '/apartments'],
  );
});

test('only a call whose language the file renders in is a localized link', async () => {
  const rendersIn = async (language) => language === 'locale';
  const read = await links.requestLocalizedLinks(
    [
      { name: 'buttonHref', expression: 'localizedPath("/apartments", locale)' },
      { name: 'secondaryHref', expression: 'localizedPath("/apartments", "en")' },
      { name: 'otherHref', expression: 'pick("/apartments", item)' },
    ],
    'value',
    rendersIn,
  );
  assert.deepEqual(read, [['buttonHref', { expression: 'localizedPath("/apartments", locale)', origin: 'value' }]]);
});

test('the Component Properties editor writes the label of the interface language and keeps every other tag', () => {
  const description = 'The large heading.\n@label:de Überschrift\n@group Content\n@group:de Inhalt\n@hidden';
  const english = settings.withPresentationName(description, 'label', 'en', 'Heading');
  assert.equal(english, `${description}\n@label:en Heading`);
  assert.equal(settings.presentationName(english, 'label', 'de'), 'Überschrift');
  assert.equal(settings.presentationName(english, 'label', 'en'), 'Heading');
  const german = settings.withPresentationName(english, 'label', 'de', 'Titel');
  assert.equal(german, english.replace('@label:de Überschrift', '@label:de Titel'));
  assert.equal(settings.withPresentationName(german, 'label', 'de', ''), english.replace('@label:de Überschrift\n', ''));
  assert.equal(settings.presentationFallback(description, 'group'), 'Content');
  assert.equal(settings.presentationName(description, 'group', 'de-CH'), 'Inhalt');
  // The tooltip never shows them, and editing the tooltip keeps them.
  assert.equal(settings.tooltipOf(description), 'The large heading.');
  const retold = settings.withTooltip(description, 'The heading of the section.');
  assert.equal(settings.tooltipOf(retold), 'The heading of the section.');
  for (const line of ['@label:de Überschrift', '@group Content', '@group:de Inhalt', '@hidden']) {
    assert.ok(retold.includes(line), `${line} is kept when the tooltip changes`);
  }
});

test('in a doc with lines only a tag that starts a line counts, as the Properties editor reads it', () => {
  const description = 'Use @label to rename it, or @hidden to hide it.\n@label:de Überschrift\n * @group Content';
  const read = tags.readPropTags(description);
  assert.equal(read.label, undefined, 'a tag mentioned in prose is no tag');
  assert.equal(read.hidden, false);
  assert.deepEqual(read.labels, { de: 'Überschrift' });
  assert.equal(read.group, 'Content', 'a JSDoc line keeps its star');
  // The editor reads the same lines the same way.
  assert.equal(settings.presentationName(description, 'label', 'de'), 'Überschrift');
  assert.equal(settings.presentationFallback(description, 'label'), undefined);
  // The scanner's one-line form keeps a tag where a word starts.
  assert.equal(tags.readPropTags('Internal. @hidden').hidden, true);
});

test('a section is one section in every language: keyed by its untagged or English name, joined by a name it shares', () => {
  const field = (name, documentation) => ({ name, type: 'string', doc: documentation });
  const schema = [
    field('columns', '@group:de Aufbau @group:en Layout'),
    field('gap', '@group Layout'),
    field('align', '@group:de Aufbau'),
    field('title', '@group:fr Contenu'),
    field('text', '@group:fr Contenu'),
  ];
  const de = presentation.propSections(schema, 'de');
  assert.deepEqual(
    de.map((section) => [section.key, section.title, names(section.fields)]),
    [
      ['Layout', 'Aufbau', ['columns', 'gap', 'align']],
      ['Contenu', 'Contenu', ['title', 'text']],
    ],
  );
  assert.deepEqual(
    presentation.propSections(schema, 'en').map((section) => [section.key, section.title]),
    [
      ['Layout', 'Layout'],
      ['Contenu', 'Contenu'],
    ],
  );
});

test('"Open in" is only taken into the link field the link is drawn as', () => {
  const href = { name: 'buttonHref', type: 'string', format: 'link' };
  const target = { name: 'buttonTarget', type: 'enum', options: ['_self', '_blank'], default: '_self' };
  const schema = [href, target];
  const listed = (values, drawn) => names(presentation.listedProps(schema, values, drawn));
  assert.deepEqual(listed({}), ['buttonHref']);
  assert.deepEqual(listed({ buttonHref: { type: 'string', value: '/about' } }), ['buttonHref']);
  // Drawn as code: the target is a row of its own.
  assert.deepEqual(listed({ buttonHref: { type: 'expr', value: 'item.href' } }), ['buttonHref', 'buttonTarget']);
  // The host says the link is not drawn as the link field (a spread fills it).
  assert.deepEqual(
    listed({}, () => false),
    ['buttonHref', 'buttonTarget'],
  );
  // A hidden link draws nothing, so its target stays where it can be set.
  const hiddenLink = [{ ...href, doc: '@hidden' }, target];
  assert.deepEqual(names(presentation.listedProps(hiddenLink, {})), ['buttonTarget']);
  assert.equal(presentation.drawnOpenIn(hiddenLink[0], hiddenLink, {}, presentation.plainLinkDrawn), undefined);
});

test('a page can make the helper call when it imports or declares the helper', () => {
  assert.equal(links.pageHasHelper('---\nimport { getLocaleFromUrl, localizedPath } from "../../i18n/utils";\n---', 'localizedPath'), true);
  assert.equal(links.pageHasHelper('---\nimport {localizedPath} from "../i18n";\n---', 'localizedPath'), true);
  assert.equal(links.pageHasHelper('---\nimport { path as localizedPath } from "../i18n";\n---', 'localizedPath'), true);
  assert.equal(links.pageHasHelper('---\nfunction localizedPath(path, locale) { return path; }\n---', 'localizedPath'), true);
  assert.equal(links.pageHasHelper('---\nimport { localizedPathFor } from "../i18n";\n---', 'localizedPath'), false);
  assert.equal(links.pageHasHelper('---\nimport { localizedPath as lp } from "../i18n";\n---', 'localizedPath'), false);
  assert.equal(links.pageHasHelper('---\n---', 'localizedPath'), false);
});
