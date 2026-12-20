// Goal: page and folder ordering uses Navigator's gap targets and drag lifecycle.
// Method: mount the real page tree and ordering hook, dispatch native drag events, and verify
// saved order, invalid payload rejection, cancellation, and move-into-folder event isolation.
// A second site keeps every page under `[...lang]/`, the folder a site routes its languages
// through: the panel does not draw that folder, so its pages are rows of the top level, ordered
// among the pages beside the folder by their real paths, and no drag moves a file out of it.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources');

// Mounts the tree for a list of page files, with what the Pages panel passes it, and answers what the test drives.
async function mountTree(pageNames, folders) {
  const directory = repoPath('node_modules/.stacki-test/page-drag');
  fs.mkdirSync(directory, { recursive: true });
  const outfile = path.join(directory, 'test.cjs');
  await esbuild.build({
    stdin: {
      resolveDir: repoPath('src'),
      loader: 'tsx',
      contents: `
        export { PageTreeView } from './features/pages/PageTreeView';
        export { buildPageTree, hiddenPageFolders, pageLevelOf } from './features/pages/pageTree';
        export { usePageOrderDrag } from './features/pages/usePageOrderDrag';
        export { NO_PAGE_NAMING } from './lib/pageName';
        export { homePagesOf } from '../shared/properties/pageSettings';
      `,
    },
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    logLevel: 'silent',
  });
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
  for (const key of ['window', 'document', 'HTMLElement', 'Element', 'Node']) {
    global[key] = key === 'window' ? dom.window : dom.window[key];
  }
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const React = require('react');
  const { act } = React;
  const { createRoot } = require('react-dom/client');
  const { PageTreeView, buildPageTree, hiddenPageFolders, pageLevelOf, usePageOrderDrag, NO_PAGE_NAMING, homePagesOf } = require(outfile);
  const pages = pageNames.map((name) => ({
    name,
    path: '/site/src/pages/' + name,
    // A folder's `index` is the folder's own address, as the scan reports it.
    route: ('/' + name.replace('.astro', '')).replace(/\/index$/, '') || '/',
  }));
  const tree = buildPageTree(pages, folders);
  const hidden = hiddenPageFolders(tree, NO_PAGE_NAMING);
  const homes = homePagesOf(pageNames);
  const saved = [];
  const moves = [];
  function App() {
    const [order, setOrder] = React.useState({ version: 1, entries: [] });
    const [dropDirectory, setDropDirectory] = React.useState();
    const reorder = usePageOrderDrag({
      order,
      enabled: true,
      save: (next) => {
        saved.push(next);
        setOrder(next);
      },
      levelOf: (key) => pageLevelOf(key, hidden),
    });
    return React.createElement(PageTreeView, {
      order,
      naming: NO_PAGE_NAMING,
      hidden,
      homes: new Set(homes),
      reorder,
      node: tree,
      rel: '',
      depth: 0,
      currentPage: pages[0],
      collapsed: new Set(),
      editing: { kind: 'none' },
      dropDirectory,
      actions: {
        select() {},
        removePage() {},
        movePage() {},
        removeFolder() {},
        renameFolder() {},
        setEditing() {},
        toggleFolder() {},
        dragOver: (_event, rel) => setDropDirectory(rel),
        drop: (_event, rel) => {
          moves.push(rel);
          setDropDirectory(undefined);
        },
      },
    });
  }
  const root = createRoot(document.getElementById('root'));
  const row = (key) => document.querySelector(`[data-order-key="${key}"]`);
  const gap = (parent, index) => document.querySelector(`[data-drop-parent="${parent}"][data-drop-index="${index}"]`);
  let transfer;
  function begin(key) {
    const data = new Map();
    transfer = {
      types: [],
      setData(type, value) {
        data.set(type, value);
        this.types = [...data.keys()];
      },
      getData(type) {
        return data.get(type) ?? '';
      },
    };
    dispatch(row(key), 'dragstart');
  }
  function dispatch(element, type) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: transfer });
    act(() => element.dispatchEvent(event));
    return event;
  }
  await act(async () => root.render(React.createElement(App)));
  return {
    saved,
    moves,
    row,
    gap,
    begin,
    dispatch,
    act,
    forge: (type, value) => transfer.setData(type, value),
    rows: () => [...document.querySelectorAll('[data-order-key]')].map((element) => element.getAttribute('data-order-key')),
    labels: () => [...document.querySelectorAll('[data-order-key]')].map((element) => element.querySelector('.label, .file-row-name')?.textContent ?? ''),
    close: async () => {
      await act(async () => root.unmount());
      dom.window.close();
    },
  };
}

test('pages and folders share gap ordering and cancel without saving', async () => {
  const { saved, moves, row, gap, begin, dispatch, act, forge, close } = await mountTree(
    ['index.astro', 'contact.astro', 'about/index.astro', 'about/story.astro'],
    ['about', 'campus'],
  );
  try {
    assert.equal(document.querySelectorAll('.drag-handle').length, 0);
    assert.equal(row('index.astro').style.paddingInlineStart, '8px');
    assert.equal(row('about/index.astro').style.paddingInlineStart, '22px');
    assert.equal(gap('', 0).classList.contains('nav-gap-overlay'), true);
    assert.equal(gap('', 0).style.pointerEvents, 'none');
    begin('campus/');
    assert.equal(gap('', 0).style.pointerEvents, '');
    assert.equal(gap('about', 0).style.pointerEvents, 'none');
    assert.equal(dispatch(gap('', 0), 'dragover').defaultPrevented, true);
    assert.ok(gap('', 0).querySelector('.drop-indicator'));
    dispatch(gap('', 0), 'drop');
    assert.deepEqual(saved.at(-1).entries, ['campus/', 'index.astro', 'about/', 'contact.astro']);
    assert.equal(document.querySelector('.drop-indicator') === null, true);
    begin('index.astro');
    dispatch(gap('', 4), 'dragover');
    dispatch(gap('', 4), 'drop');
    assert.deepEqual(saved.at(-1).entries, ['campus/', 'about/', 'contact.astro', 'index.astro']);
    begin('about/story.astro');
    assert.equal(dispatch(gap('about', 0), 'dragover').defaultPrevented, true);
    dispatch(gap('about', 0), 'drop');
    assert.deepEqual(saved.at(-1).entries.slice(-2), ['about/story.astro', 'about/index.astro']);
    begin('contact.astro');
    assert.equal(dispatch(gap('about', 0), 'dragover').defaultPrevented, false);
    dispatch(gap('', 0), 'dragover');
    act(() => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })));
    assert.equal(document.querySelector('.drop-indicator') === null, true);
    assert.equal(dispatch(gap('', 0), 'dragover').defaultPrevented, false);
    assert.equal(saved.length, 3);
    begin('contact.astro');
    dispatch(gap('', 0), 'dragover');
    dispatch(row('about/'), 'dragover');
    assert.equal(document.querySelector('.drop-indicator') === null, true);
    assert.equal(row('about/').style.borderColor, 'var(--accent)');
    dispatch(row('about/'), 'drop');
    assert.deepEqual(moves, ['about']);
    assert.equal(saved.length, 3);
    begin('campus/');
    forge('application/x-stacki-page-order', '../escape.astro');
    dispatch(gap('', 4), 'drop');
    assert.equal(saved.length, 3);
  } finally {
    await close();
  }
});

test('a folder that only stands for the language is not drawn: its pages are ordered at the top level', async () => {
  const { saved, moves, row, gap, begin, dispatch, rows, close } = await mountTree(
    ['[...lang]/index.astro', '[...lang]/about.astro', '[...lang]/apartment/[slug].astro', '[...lang]/apartment/index.astro', 'kit.astro', '404.astro'],
    ['[...lang]', '[...lang]/apartment'],
  );
  try {
    assert.equal(row('[...lang]/') ?? undefined, undefined, 'the language folder has no row');
    assert.deepEqual(rows(), [
      '[...lang]/index.astro',
      '[...lang]/apartment/',
      '[...lang]/apartment/index.astro',
      '[...lang]/apartment/[slug].astro',
      '[...lang]/about.astro',
      'kit.astro',
      '404.astro',
    ]);
    assert.equal(row('[...lang]/about.astro').style.paddingInlineStart, '8px', 'its pages sit at the top level');
    assert.equal(row('[...lang]/apartment/').style.paddingInlineStart, '8px', 'and so do its folders');
    assert.equal(row('[...lang]/apartment/index.astro').style.paddingInlineStart, '22px');
    assert.equal(row('[...lang]/index.astro').querySelector('.sub').textContent, '/', 'the row shows the address without the parameter');
    assert.equal(row('[...lang]/apartment/').querySelector('.sub').textContent, '/apartment');
    // The page that serves the site's root is the homepage, and its row carries the house, not a template's icon.
    assert.ok(row('[...lang]/index.astro').querySelector('[data-central-icon="home"]'), 'the homepage row carries the house');
    assert.equal(row('[...lang]/apartment/index.astro').querySelector('[data-central-icon="home"]') ?? undefined, undefined);
    assert.equal(row('[...lang]/about.astro').querySelector('[data-central-icon="home"]') ?? undefined, undefined);
    // A page beside the folder moves between the pages inside it: one level, real paths, one run in the order file.
    begin('kit.astro');
    assert.equal(gap('', 1).style.pointerEvents, '', 'the top level takes the drop');
    assert.equal(dispatch(gap('', 1), 'dragover').defaultPrevented, true);
    dispatch(gap('', 1), 'drop');
    assert.deepEqual(saved.at(-1).entries, ['[...lang]/index.astro', 'kit.astro', '[...lang]/apartment/', '[...lang]/about.astro', '404.astro']);
    assert.equal(rows()[1], 'kit.astro');
    // A page inside the folder moves the same way.
    begin('[...lang]/about.astro');
    assert.equal(dispatch(gap('', 0), 'dragover').defaultPrevented, true);
    dispatch(gap('', 0), 'drop');
    assert.deepEqual(saved.at(-1).entries, ['[...lang]/about.astro', '[...lang]/index.astro', 'kit.astro', '[...lang]/apartment/', '404.astro']);
    // A page of a folder that is drawn still orders only inside it.
    begin('[...lang]/apartment/[slug].astro');
    assert.equal(dispatch(gap('', 0), 'dragover').defaultPrevented, false);
    assert.equal(dispatch(gap('[...lang]/apartment', 0), 'dragover').defaultPrevented, true);
    dispatch(gap('[...lang]/apartment', 0), 'drop');
    assert.deepEqual(saved.at(-1).entries.slice(-2), ['[...lang]/apartment/[slug].astro', '[...lang]/apartment/index.astro']);
    assert.deepEqual(saved.at(-1).entries.slice(0, 5), ['[...lang]/about.astro', '[...lang]/index.astro', 'kit.astro', '[...lang]/apartment/', '404.astro']);
    assert.deepEqual(moves, [], 'ordering moved no file');
  } finally {
    await close();
  }
});
