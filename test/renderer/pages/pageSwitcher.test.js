// Goal: a quick page-menu press selects the page before focus or rerender can
// remove the row and swallow its later click.
// Method: mount the real switcher, open it, send a primary mouse pointerdown to
// another page, and verify the selected page and closed menu immediately.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test/page-switcher');
fs.mkdirSync(directory, { recursive: true });
esbuild.buildSync({
  entryPoints: [repoPath('src/features/pages/PageSwitcher.tsx')],
  outfile: path.join(directory, 'pageSwitcher.js'),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  logLevel: 'silent',
});

test('a quick press commits a page choice', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node']) {
    global[key] = key === 'window' ? dom.window : dom.window[key];
  }
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const PageSwitcher = require(path.join(directory, 'pageSwitcher.js')).default;
  const pages = [
    { name: 'index.astro', path: '/index.astro', route: '/' },
    { name: 'about.astro', path: '/about.astro', route: '/about' },
  ];
  const picks = [];
  const root = createRoot(document.getElementById('root'));
  function Harness() {
    const [currentPage, setCurrentPage] = React.useState(pages[0]);
    return React.createElement(PageSwitcher, {
      pages,
      currentPage,
      onSelect: (page) => {
        picks.push(page.path);
        setCurrentPage(page);
      },
    });
  }
  const act = (action) =>
    React.act(async () => {
      await action();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  try {
    await act(() => root.render(React.createElement(Harness)));
    await act(() => document.querySelector('.page-switch-btn').click());
    const row = [...document.querySelectorAll('.page-menu-item')].find((item) => item.textContent.includes('About'));
    assert.ok(row);
    await act(() => {
      const down = new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0 });
      Object.defineProperty(down, 'pointerType', { value: 'mouse' });
      row.dispatchEvent(down);
    });
    assert.deepEqual(picks, ['/about.astro']);
    assert.match(document.querySelector('.page-switch-btn').textContent, /About/);
    assert.equal(document.querySelector('.page-menu') ?? undefined, undefined);
  } finally {
    await act(() => root.unmount());
    dom.window.close();
  }
});

// Goal: the menu opens with the page being edited highlighted, not the first
// row, so the highlight agrees with the check and Enter keeps the page.
// Method: pick the second page, reopen the menu, and read which row is
// highlighted; then check the pure opening-row helper at its edges.
test('the menu opens on the current page', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node']) {
    global[key] = key === 'window' ? dom.window : dom.window[key];
  }
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const PageSwitcher = require(path.join(directory, 'pageSwitcher.js')).default;
  const pages = [
    { name: 'about.astro', path: '/about.astro', route: '/about' },
    { name: 'index.astro', path: '/index.astro', route: '/' },
    { name: 'studio.astro', path: '/studio.astro', route: '/studio' },
  ];
  const root = createRoot(document.getElementById('root'));
  const act = (action) =>
    React.act(async () => {
      await action();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  try {
    await act(() => root.render(React.createElement(PageSwitcher, { pages, currentPage: pages[2], onSelect: () => undefined })));
    await act(() => document.querySelector('.page-switch-btn').click());
    const highlighted = document.querySelector('.page-menu-item.highlight');
    assert.ok(highlighted);
    assert.match(highlighted.textContent, /Studio/);
    assert.equal(highlighted.dataset.tooltip, '/studio', 'the address is the row’s tooltip, not a line of its own');
    assert.ok(highlighted.classList.contains('current'));
  } finally {
    await act(() => root.unmount());
    dom.window.close();
  }
});

test('the opening row falls back to the first row', () => {
  const { pageSwitcherOpeningIndex } = require(path.join(directory, 'pageSwitcher.js'));
  const pages = [
    { name: 'a.astro', path: '/a.astro', route: '/a' },
    { name: 'b.astro', path: '/b.astro', route: '/b' },
  ];
  assert.equal(pageSwitcherOpeningIndex(pages, pages[1]), 1);
  assert.equal(pageSwitcherOpeningIndex(pages, undefined), 0);
  assert.equal(pageSwitcherOpeningIndex(pages, { name: 'x.astro', path: '/x.astro', route: '/x' }), 0);
  assert.equal(pageSwitcherOpeningIndex([], undefined), 0);
});

// Goal: the menu reads like Webflow's. On a page it shows "Current page" with the page and its settings gear, then
// the pages in sections (Pages, CMS collection pages, Utility pages), no address under any name. On a CMS template
// it opens on the template's items, named by what they are, and Back returns to the pages.
// Method: mount the real switcher on a template with entries in two languages, read the item view, pick an item,
// go back, read the sections, and press the gear.
test('a template opens on its items, Back shows the sections, the gear opens the settings', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node']) {
    global[key] = key === 'window' ? dom.window : dom.window[key];
  }
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const PageSwitcher = require(path.join(directory, 'pageSwitcher.js')).default;
  const pages = [
    { name: '[...lang]/index.astro', path: '/p/[...lang]/index.astro', route: '/[...lang]' },
    { name: '[...lang]/about.astro', path: '/p/[...lang]/about.astro', route: '/[...lang]/about' },
    { name: '[...lang]/apartment/[slug].astro', path: '/p/[...lang]/apartment/[slug].astro', route: '/[...lang]/apartment/[slug]' },
    { name: '404.astro', path: '/p/404.astro', route: '/404' },
  ];
  const entries = [
    { route: '/apartment/oda-deluxe-suite', label: 'x', params: { lang: undefined, slug: 'oda-deluxe-suite' } },
    { route: '/apartment/oda-lifestyle-suite', label: 'x', params: { lang: undefined, slug: 'oda-lifestyle-suite' } },
    { route: '/en/apartment/oda-deluxe-suite', label: 'x', params: { lang: 'en', slug: 'oda-deluxe-suite' } },
  ];
  const picks = [];
  const settings = [];
  const root = createRoot(document.getElementById('root'));
  const act = (action) =>
    React.act(async () => {
      await action();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  const texts = (selector) => [...document.querySelectorAll(selector)].map((element) => element.textContent.trim());
  try {
    await act(() =>
      root.render(
        React.createElement(PageSwitcher, {
          pages,
          currentPage: pages[2],
          onSelect: () => undefined,
          onOpenSettings: (page) => settings.push(page.path),
          items: { pattern: pages[2].route, entries, index: 0, onPick: (index) => picks.push(index) },
        }),
      ),
    );
    const button = document.querySelector('.page-switch-btn');
    assert.match(button.textContent, /Apartment Template/);
    assert.match(button.querySelector('.page-switch-item').textContent, /Oda Deluxe Suite/);
    await act(() => button.click());
    assert.match(document.querySelector('.page-menu-head').textContent, /Apartment Template/);
    assert.deepEqual(texts('.page-menu-item'), ['Oda Deluxe Suite', 'Oda Lifestyle Suite'], 'one language, readable names');
    await act(() => [...document.querySelectorAll('.page-menu-item')][1].click());
    assert.deepEqual(picks, [1]);
    await act(() => button.click());
    await act(() => document.querySelector('.page-menu-back').click());
    assert.deepEqual(texts('.page-menu-section'), ['Pages', 'CMS collection pages', 'Utility pages']);
    assert.deepEqual(texts('.page-menu-item'), ['Home', 'About', 'Apartment Template', '404']);
    assert.equal(document.querySelector('.page-menu-route') ?? undefined, undefined, 'no address line');
    assert.match(document.querySelector('.page-menu-head').textContent, /Current page/);
    await act(() => document.querySelector('.page-menu-gear').click());
    assert.deepEqual(settings, ['/p/[...lang]/apartment/[slug].astro']);
    assert.equal(document.querySelector('.page-menu') ?? undefined, undefined);
  } finally {
    await act(() => root.unmount());
    dom.window.close();
  }
});
