// Goal: on a site that builds every language from one page file (its pages sit under `[...lang]/`, a folder the Pages
// panel does not draw), a new page and a new folder are made beside those files by default, so they exist in every
// language; the dialog says so and lets the person pick the root instead. A site without such a folder sees the
// dialog as it always was and makes pages at the root.
// Method: mount the real dialog and the real Pages panel in jsdom, type and click through DOM events, and read what
// the host was asked to create.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const React = require('react');
const { act } = React;
const { repoPath, ROOT } = require('../../helpers/sources');

const output = repoPath('node_modules/.stacki-test/new-page-languages.cjs');
fs.mkdirSync(path.dirname(output), { recursive: true });
buildSync({
  stdin: {
    contents: `export { NewPageModal } from './src/features/pages/PageDialogs';
    export { default as PagesPanel } from './src/features/pages/PagesPanel';`,
    resolveDir: ROOT,
    loader: 'tsx',
  },
  outfile: output,
  bundle: true,
  format: 'cjs',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});

function fixture(context) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  require('../../helpers/popupDom').installPopupDOM(dom.window);
  global.window = dom.window;
  global.document = dom.window.document;
  global.navigator = dom.window.navigator;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  context.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  });
  const type = (value) =>
    act(async () => {
      const input = document.querySelector('.modal input');
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
  const click = (element) => act(async () => element.click());
  return { dom, root, components: require(output), type, click };
}
const labels = () => [...document.querySelectorAll('.modal-body label')].map((label) => label.textContent);
const create = () => [...document.querySelectorAll('.modal-footer button')].find((button) => button.textContent === 'Create Page');

test('a site with a language folder makes the new page in every language unless the root is picked', async (context) => {
  const setup = fixture(context);
  const created = [];
  const show = (key) =>
    act(async () =>
      setup.root.render(
        React.createElement(setup.components.NewPageModal, {
          key,
          layouts: [],
          languageFolder: '[...lang]',
          onClose() {},
          onCreate: (name, layout) => created.push([name, layout]),
        }),
      ),
    );
  await show('first');
  assert.deepEqual(labels(), ['Page name (e.g. "about" or "blog/post-1")', 'Languages', 'Layout']);
  const choice = document.querySelector('[aria-label="Languages"]');
  assert.equal(choice.textContent, 'In all languages', 'the default says where the page goes');
  await setup.type('  Über uns ');
  await setup.click(create());
  assert.deepEqual(created, [['[...lang]/Über uns', undefined]], 'the host slugs the name; the folder is kept as written');
  await show('nested');
  await setup.type('blog/post-1');
  await setup.click(create());
  assert.deepEqual(created.at(-1), ['[...lang]/blog/post-1', undefined]);
  // The person picks the root: one language, outside the folder.
  await show('root');
  await setup.click(document.querySelector('[aria-label="Languages"]'));
  const option = [...document.querySelectorAll('[role="option"]')].find((item) => item.textContent.includes('Only at the root'));
  assert.ok(option, 'the root is offered');
  await act(async () => {
    option.dispatchEvent(new setup.dom.window.MouseEvent('mousedown', { bubbles: true }));
    option.dispatchEvent(new setup.dom.window.MouseEvent('mouseup', { bubbles: true }));
    option.click();
  });
  assert.equal(document.querySelector('[aria-label="Languages"]').textContent, 'Only at the root, in one language');
  await setup.type('kit');
  await setup.click(create());
  assert.deepEqual(created.at(-1), ['kit', undefined]);
});

test('a site without one sees the dialog as it was and makes the page at the root', async (context) => {
  const setup = fixture(context);
  const created = [];
  await act(async () =>
    setup.root.render(React.createElement(setup.components.NewPageModal, { layouts: [], onClose() {}, onCreate: (name) => created.push(name) })),
  );
  assert.deepEqual(labels(), ['Page name (e.g. "about" or "blog/post-1")', 'Layout']);
  await setup.type('about');
  await setup.click(create());
  assert.deepEqual(created, ['about']);
});

test('a new folder goes into the language folder too, and to the root on any other site', async (context) => {
  const setup = fixture(context);
  const page = (name) => ({ path: '/site/src/pages/' + name, name, route: '/' + name.replace(/\.astro$/, '') });
  const asked = [];
  const panel = (names) =>
    act(async () =>
      setup.root.render(
        React.createElement(setup.components.PagesPanel, {
          key: names.join(),
          scan: { pages: names.map(page), pageFolders: [], layouts: [] },
          currentPage: undefined,
          onSelect() {},
          onCreate() {},
          onMovePage() {},
          onRenameFolder() {},
          onCreateFolder: async (parent) => {
            asked.push(parent);
            return undefined;
          },
          onRename: async () => undefined,
        }),
      ),
    );
  await panel(['[...lang]/index.astro', '[...lang]/about.astro', 'kit.astro']);
  await setup.click(document.querySelector('[aria-label="New folder"]'));
  await panel(['index.astro', 'about.astro']);
  await setup.click(document.querySelector('[aria-label="New folder"]'));
  // A folder named after one language is not where pages for every language live.
  await panel(['index.astro', 'en/index.astro']);
  await setup.click(document.querySelector('[aria-label="New folder"]'));
  assert.deepEqual(asked, ['[...lang]', '', '']);
});

// Goal (fork): the panel draws no folder without a page in it (an empty one, or endpoints only: a real site's `api/`
// and `images/`), but a folder the person makes there is drawn at once, while it is still empty, so it can be named
// and filled. Method: the real panel with a scan whose folder list holds those folders, then the New folder button
// with a host that makes the folder and scans again.
test('folders without pages are not drawn; a folder just made is', async (context) => {
  const setup = fixture(context);
  const page = (name) => ({ path: '/site/src/pages/' + name, name, route: '/' + name.replace(/\.astro$/, '') });
  const pages = ['[...lang]/index.astro', '[...lang]/about.astro', '[...lang]/guest/guide.astro'].map(page);
  let folders = ['api', 'images', 'drafts', '[...lang]', '[...lang]/guest'];
  const panel = () =>
    act(async () =>
      setup.root.render(
        React.createElement(setup.components.PagesPanel, {
          scan: { pages, pageFolders: folders, layouts: [] },
          currentPage: undefined,
          onSelect() {},
          onCreate() {},
          onMovePage() {},
          onRenameFolder() {},
          // The host makes the folder; its next scan (the render after the click) lists it.
          onCreateFolder: async (parent) => {
            folders = [...folders, `${parent}/new-folder`];
            return `${parent}/new-folder`;
          },
          onRename: async () => undefined,
        }),
      ),
    );
  const folderRows = () =>
    [...document.querySelectorAll('[data-order-key]')].map((element) => element.getAttribute('data-order-key')).filter((key) => key.endsWith('/'));
  await panel();
  assert.deepEqual(folderRows(), ['[...lang]/guest/'], 'the folder with a page; not api/, images/ or the empty drafts/');
  await setup.click(document.querySelector('[aria-label="New folder"]'));
  await panel();
  assert.deepEqual(folderRows().sort(), ['[...lang]/guest/', '[...lang]/new-folder/'], 'the new, empty folder is drawn');
});
