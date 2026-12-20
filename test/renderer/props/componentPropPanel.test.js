// Goal: a component instance's Settings panel looks and works like Webflow's component properties panel: the props in
// collapsible sections named in the interface's language (closed sections remembered per component), each prop under
// its label with its code name as the tooltip, `show*` switches as Visible / Hidden and others as Yes / No, a link as
// rows (Type, then the URL field or the page menu, then "Open in" only where a sibling prop keeps it), and a localized
// page link (`localizedPath("/apartments", locale)`) as Type Page with the page by name, where picking another page
// rewrites only the path in the call. An element's fields (no component) keep their code names and have no sections.
//
// Method: the real ComponentPropFields and PropField in jsdom, under the German catalog, with a schema the real prop
// scanner reads from a fixture modelled on a real multilingual site's call-to-action section. Driven as a person
// would: clicks on headings, on segments, on menu rows; each step checked by what is drawn and what is written.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test/component-prop-panel');
fs.mkdirSync(directory, { recursive: true });
const output = path.join(directory, 'component-prop-panel.cjs');
buildSync({
  stdin: {
    contents: [
      "export { default as PropField } from './src/features/props/PropField';",
      "export { ComponentPropFields } from './src/features/props/ComponentPropFields';",
      "export { PropFieldExtrasContext } from './src/features/props/propFieldExtras';",
      "export { LocaleContext, buildLocaleValue } from './src/lib/i18n/localeContext';",
      "export { messages as german } from './shared/properties/i18n/messages/de/index';",
      "export { parsePropSchema } from './electron/parse/astroPropSchema';",
    ].join('\n'),
    resolveDir: ROOT,
    loader: 'ts',
  },
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});

const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' });
global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;
for (const name of [
  'Node',
  'Element',
  'HTMLElement',
  'MutationObserver',
  'DOMRect',
  'Window',
  'KeyboardEvent',
  'MouseEvent',
  'FocusEvent',
  'PointerEvent',
  'CSS',
]) {
  if (dom.window[name] !== undefined) {
    global[name] = dom.window[name];
  }
}
global.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
global.IS_REACT_ACT_ENVIRONMENT = true;
global.ResizeObserver = dom.window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
dom.window.Range.prototype.getClientRects = () => [];
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
require('../../helpers/popupDom.js').installPopupDOM(dom.window);
const modules = require(output);
const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;

const GERMAN = modules.buildLocaleValue('de', modules.german, () => {});

const CTA_SECTION = `---
interface Props {
  /**
   * The large heading.
   * @label:de Überschrift
   * @group Content
   * @group:de Inhalt
   */
  heading?: string;
  /**
   * The button's words.
   * @label:de Knopf-Text
   * @group Link
   * @group:de Link
   */
  buttonLabel?: string;
  /**
   * Where the button goes.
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
  /** Whether the section is wide. */
  wide?: boolean;
}
const { heading = "Your moment starts here", buttonLabel = "Button", buttonHref, colorMode = "base", showBrandLine = true, wide = false } = Astro.props;
---
<section></section>
`;
const SCHEMA = modules.parsePropSchema(CTA_SECTION);

const page = (name, route) => ({ path: `/site/src/pages/${name}`, name, route, title: undefined });
const PAGES = [
  page('[...lang]/index.astro', '/[...lang]'),
  page('[...lang]/apartments.astro', '/[...lang]/apartments'),
  page('[...lang]/about.astro', '/[...lang]/about'),
];
const LINKS = { pages: PAGES, sectionIds: [] };

// The panel as the Settings panel draws a component instance: the German interface, the host's extras, the writes recorded.
async function draw({ schema = SCHEMA, values: initial = {}, extras = () => undefined, component = 'SectionCtaInfo', spreadReaches } = {}) {
  const writes = [];
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  function Panel() {
    const [values, setValues] = React.useState(initial);
    const setProp = (name, value) => {
      writes.push([name, value]);
      setValues((now) => {
        const next = { ...now };
        if (value === undefined) {
          delete next[name];
        } else {
          next[name] = value;
        }
        return next;
      });
    };
    const renderField = (field) =>
      React.createElement(modules.PropField, {
        key: field.name,
        field,
        value: values[field.name],
        linkContext: LINKS,
        assetContext: { projectPath: '/site' },
        onChange: (next) => setProp(field.name, next),
      });
    return React.createElement(modules.ComponentPropFields, { component, fields: schema, values, setProp, renderField, spreadReaches });
  }
  const element = React.createElement(
    modules.LocaleContext.Provider,
    { value: GERMAN },
    React.createElement(modules.PropFieldExtrasContext.Provider, { value: extras }, React.createElement(Panel)),
  );
  await act(async () => root.render(element));
  return { container, root, writes };
}

const click = (element) => act(async () => element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
const headings = (container) => [...container.querySelectorAll('.props-section .props-group-name')].map((node) => node.textContent);
const fieldOf = (container, name) => container.querySelector(`[data-prop-name="${name}"]`)?.closest('.props-field') ?? undefined;
const labelOf = (container, name) => fieldOf(container, name)?.querySelector('.prop-label');
const segmentsOf = (field) => [...field.querySelectorAll('button')].map((button) => button.textContent.trim()).filter((text) => text !== '');

test('sections in the interface order, named in German, each prop under its label with the code name as tooltip', async () => {
  const { container, root } = await draw();
  assert.deepEqual(headings(container), ['Inhalt', 'Link', 'Darstellung', 'Weitere']);
  assert.equal(labelOf(container, 'heading').textContent.trim(), 'Überschrift');
  assert.equal(labelOf(container, 'heading').getAttribute('data-tooltip'), 'heading');
  assert.equal(labelOf(container, 'buttonHref').textContent.trim(), 'Knopf-Ziel');
  // A prop without a label goes by its code name in words.
  assert.equal(labelOf(container, 'showBrandLine').textContent.trim(), 'Show Brand Line');
  await act(async () => root.unmount());
});

test('a heading closes its section, and the closed section is remembered for the component', async () => {
  localStorage.clear();
  const first = await draw();
  const link = [...first.container.querySelectorAll('.props-group-head')].find((head) => head.textContent.includes('Link'));
  assert.equal(link.getAttribute('aria-expanded'), 'true');
  await click(link);
  assert.equal(link.getAttribute('aria-expanded'), 'false');
  assert.equal(fieldOf(first.container, 'buttonHref'), undefined, 'the props of a closed section are not drawn');
  assert.ok(fieldOf(first.container, 'heading'), 'the other sections stay open');
  await act(async () => first.root.unmount());
  const again = await draw();
  assert.equal(fieldOf(again.container, 'buttonHref'), undefined, 'still closed when the instance is selected again');
  assert.deepEqual(JSON.parse(localStorage.getItem('stacki.props.sectionsClosed')), { SectionCtaInfo: ['Link'] }, 'kept by the section key');
  const reopen = [...again.container.querySelectorAll('.props-group-head')].find((head) => head.textContent.includes('Link'));
  await click(reopen);
  assert.ok(fieldOf(again.container, 'buttonHref'), 'opened again');
  assert.equal(localStorage.getItem('stacki.props.sectionsClosed'), '{}', 'a component with nothing closed is forgotten');
  await act(async () => again.root.unmount());
  const other = await draw({ component: 'SectionHero' });
  assert.ok(fieldOf(other.container, 'buttonHref'), 'another component has its own sections');
  await act(async () => other.root.unmount());
});

test('a show… switch says Sichtbar | Versteckt, any other switch Ja | Nein', async () => {
  const { container, root, writes } = await draw();
  assert.deepEqual(segmentsOf(fieldOf(container, 'showBrandLine')), ['Sichtbar', 'Versteckt']);
  assert.deepEqual(segmentsOf(fieldOf(container, 'wide')), ['Ja', 'Nein']);
  const hidden = [...fieldOf(container, 'showBrandLine').querySelectorAll('button')].find((button) => button.textContent.trim() === 'Versteckt');
  await click(hidden);
  assert.deepEqual(writes.at(-1)[0], 'showBrandLine');
  await act(async () => root.unmount());
});

test('a link is drawn as rows: Typ, then its field; "Öffnen in" only where a sibling prop keeps it', async () => {
  const plain = await draw();
  const href = fieldOf(plain.container, 'buttonHref');
  const rows = [...href.querySelectorAll('.link-row-label')].map((node) => node.textContent);
  assert.deepEqual(rows, ['Typ', 'URL']);
  assert.equal(href.querySelector('.dd-trigger').getAttribute('aria-label'), 'Typ');
  await act(async () => plain.root.unmount());

  const schema = [...SCHEMA, { name: 'buttonTarget', type: 'enum', options: ['_self', '_blank'], default: '_self' }];
  const targeted = await draw({ schema });
  assert.equal(fieldOf(targeted.container, 'buttonTarget'), undefined, 'the sibling is no row of its own');
  const field = fieldOf(targeted.container, 'buttonHref');
  assert.deepEqual(
    [...field.querySelectorAll('.link-row-label')].map((node) => node.textContent),
    ['Typ', 'URL', 'Öffnen in'],
  );
  const newTab = [...field.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Neuer Tab');
  await click(newTab);
  assert.deepEqual(targeted.writes.at(-1), ['buttonTarget', { type: 'string', value: '_blank' }]);
  await act(async () => targeted.root.unmount());
});

test('a localized page link is Typ Seite with the page by name; picking another page rewrites only its path', async () => {
  const code = 'localizedPath("/apartments", locale)';
  const extras = (name) => (name === 'buttonHref' ? { localizedLink: { expression: code, origin: 'value' } } : undefined);
  const { container, root, writes } = await draw({ values: { buttonHref: { type: 'expr', value: code } }, extras });
  const field = fieldOf(container, 'buttonHref');
  assert.deepEqual(
    [...field.querySelectorAll('.link-row-label')].map((node) => node.textContent),
    ['Typ', 'Seite'],
  );
  const [type, chosen] = field.querySelectorAll('.dd-trigger');
  assert.equal(type.querySelector('.dd-label').textContent, 'Seite');
  assert.equal(chosen.querySelector('.dd-label').textContent, 'Apartments');
  assert.equal(field.querySelector('.cm-editor, textarea') ?? undefined, undefined, 'no code is shown');
  await act(async () => chosen.click());
  const about = [...document.querySelectorAll('.dd-option')].find((row) => row.querySelector('.dd-option-label')?.textContent === 'About');
  await act(async () => about.click());
  assert.deepEqual(writes.at(-1), ['buttonHref', { type: 'expr', value: 'localizedPath("/about", locale)' }]);
  await act(async () => root.unmount());
});

test('an unset link whose default is the helper call: picking a page writes the call with the new path', async () => {
  const code = 'localizedPath("/apartments", locale)';
  const pick = async (instanceCall) => {
    const extras = (name) => (name === 'buttonHref' ? { localizedLink: { expression: code, origin: 'default', instanceCall } } : undefined);
    const drawn = await draw({ extras });
    const field = fieldOf(drawn.container, 'buttonHref');
    assert.deepEqual(
      [...field.querySelectorAll('.link-row-label')].map((node) => node.textContent),
      ['Typ', 'Seite'],
      'the default page is shown',
    );
    const chooser = field.querySelectorAll('.dd-trigger')[1];
    await act(async () => chooser.click());
    const about = [...document.querySelectorAll('.dd-option')].find((row) => row.querySelector('.dd-option-label')?.textContent === 'About');
    await act(async () => about.click());
    await act(async () => drawn.root.unmount());
    return drawn.writes;
  };
  // The page has the helper and the language: the target page `[...lang]/about.astro` is written as the call.
  assert.deepEqual(await pick(true), [['buttonHref', { type: 'expr', value: 'localizedPath("/about", locale)' }]]);
  // A page that cannot make the call gets the plain route, as any link.
  const plain = await pick(false);
  assert.equal(plain.length, 1);
  assert.equal(plain[0][1].type, 'string');
});

test('a target a spread reaches, or of a link drawn as code, stays a row of its own', async () => {
  const schema = [...SCHEMA, { name: 'buttonTarget', type: 'enum', options: ['_self', '_blank'], default: '_self' }];
  const spread = await draw({ schema, spreadReaches: (name) => name === 'buttonTarget' });
  assert.ok(fieldOf(spread.container, 'buttonTarget'), 'the spread shows in the target row');
  assert.deepEqual(
    [...fieldOf(spread.container, 'buttonHref').querySelectorAll('.link-row-label')].map((node) => node.textContent),
    ['Typ', 'URL'],
    'the link has no Open in',
  );
  await act(async () => spread.root.unmount());
  const code = await draw({ schema, values: { buttonHref: { type: 'expr', value: 'item.href' } } });
  assert.ok(fieldOf(code.container, 'buttonTarget'), 'a link shown as code leaves its target a row');
  await act(async () => code.root.unmount());
});
