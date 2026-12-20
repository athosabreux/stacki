// Goal: pages are listed in Webflow's sections. "Pages" holds what someone wrote one of, with its folders;
// "CMS collection pages" holds the templates a collection renders per entry, named "<Folder> Template"; "Utility
// pages" holds the error and password pages. A folder that only stands for the language is read past, so a page
// under `[...lang]/` is a page, not a template. A template's items are named by what they are, in one language.
// Method: the pure section and item functions on a site laid out like a real one with a `[...lang]` folder, read
// in English and in a German stand-in for the template word.
const test = require('node:test');
const assert = require('node:assert/strict');
const sections = require('../../helpers/rendererModule')('src/features/pages/pageSections.ts');
const items = require('../../helpers/rendererModule')('src/features/pages/templateItems.ts');
const tree = require('../../helpers/rendererModule')('src/features/pages/pageTree.ts');
const { ENGLISH_TRANSLATE } = require('../../helpers/rendererModule')('shared/properties/i18n/englishTranslator.ts');

const NAMING = { names: {}, locales: { folders: ['de', 'en'] } };
const page = (name, route) => ({ path: `/site/src/pages/${name}`, name, route });
const SITE = [
  page('404.astro', '/404'),
  page('[...lang]/[bereich]/[slug].astro', '/[...lang]/[bereich]/[slug]'),
  page('[...lang]/[seite].astro', '/[...lang]/[seite]'),
  page('[...lang]/about.astro', '/[...lang]/about'),
  page('[...lang]/apartment/[slug].astro', '/[...lang]/apartment/[slug]'),
  page('[...lang]/apartments.astro', '/[...lang]/apartments'),
  page('[...lang]/faq.astro', '/[...lang]/faq'),
  page('[...lang]/guest/guide.astro', '/[...lang]/guest/guide'),
  page('[...lang]/index.astro', '/[...lang]'),
  page('[...lang]/legal/[slug].astro', '/[...lang]/legal/[slug]'),
  page('early-access.astro', '/early-access'),
  page('kit.astro', '/kit'),
  page('news.astro', '/news'),
];
const GERMAN = (key, values) => (key === 'ui.page.template' ? `${values.name}-Vorlage` : ENGLISH_TRANSLATE(key, values));

test('a page under the language folder is a page; a bracket of its own makes a template; 404 is a utility page', () => {
  assert.equal(sections.pageSectionOf('[...lang]/about.astro', NAMING), 'pages');
  assert.equal(sections.pageSectionOf('[...lang]/index.astro', NAMING), 'pages');
  assert.equal(sections.pageSectionOf('en/about.astro', NAMING), 'pages');
  assert.equal(sections.pageSectionOf('[...lang]/apartment/[slug].astro', NAMING), 'collection');
  assert.equal(sections.pageSectionOf('[...lang]/[seite].astro', NAMING), 'collection');
  assert.equal(sections.pageSectionOf('en/[slug].astro', NAMING), 'collection');
  assert.equal(sections.pageSectionOf('blog/[...slug].astro', NAMING), 'collection');
  for (const name of ['404.astro', '500.astro', 'password.astro', '[...lang]/offline.astro']) {
    assert.equal(sections.pageSectionOf(name, NAMING), 'utility', name);
  }
  assert.equal(sections.pageSectionOf('blog/404.astro', NAMING), 'pages', 'only a top-level page is a server’s own');
  assert.equal(sections.isTemplatePageName('[...lang]/about.astro', NAMING), false);
  assert.equal(sections.isTemplatePageName(undefined, NAMING), false);
});

test('the real site: Pages keeps its folders with pages, templates and 404 are listed in their own sections', () => {
  const full = tree.buildPageTree(SITE, []);
  const shown = sections.pagesSectionTree(full, NAMING);
  const lang = shown.directories.get('[...lang]');
  assert.deepEqual(
    lang.pages.map((entry) => entry.name),
    ['[...lang]/about.astro', '[...lang]/apartments.astro', '[...lang]/faq.astro', '[...lang]/index.astro'],
  );
  assert.deepEqual([...lang.directories.keys()], ['guest'], 'apartment/, legal/ and [bereich]/ hold only templates');
  assert.deepEqual(
    shown.pages.map((entry) => entry.name),
    ['early-access.astro', 'kit.astro', 'news.astro'],
  );
  const templates = sections.sectionPages(SITE, 'collection', GERMAN, NAMING).map((entry) => entry.name);
  assert.deepEqual(templates, [
    '[...lang]/apartment/[slug].astro',
    '[...lang]/[bereich]/[slug].astro',
    '[...lang]/legal/[slug].astro',
    '[...lang]/[seite].astro',
  ]);
  assert.deepEqual(
    sections.sectionPages(SITE, 'utility', ENGLISH_TRANSLATE, NAMING).map((entry) => entry.name),
    ['404.astro'],
  );
});

test('an empty folder stays in Pages so it can be filled', () => {
  const full = tree.buildPageTree([page('index.astro', '/')], ['drafts']);
  assert.equal(sections.pagesSectionTree(full, NAMING).directories.has('drafts'), true);
});

test('the section titles have their catalog keys', () => {
  assert.deepEqual(
    sections.PAGE_SECTIONS.map((kind) => ENGLISH_TRANSLATE(sections.sectionTitleKey(kind))),
    ['Pages', 'CMS collection pages', 'Utility pages'],
  );
});

test('a template’s items are named by title, else by slug, and listed once in the language shown', () => {
  const pattern = '/[...lang]/apartment/[slug]';
  const entries = [
    { route: '/apartment/oda-deluxe-suite', label: 'undefined / oda-deluxe-suite', params: { lang: undefined, slug: 'oda-deluxe-suite' } },
    { route: '/apartment/oda-lifestyle-suite', label: 'undefined / oda-lifestyle-suite', params: { lang: undefined, slug: 'oda-lifestyle-suite' } },
    { route: '/en/apartment/oda-deluxe-suite', label: 'en / oda-deluxe-suite', params: { lang: 'en', slug: 'oda-deluxe-suite' } },
    {
      route: '/en/apartment/oda-lifestyle-suite',
      label: 'en / oda-lifestyle-suite',
      params: { lang: 'en', slug: 'oda-lifestyle-suite' },
      props: { apartment: { title: 'ODA Lifestyle Suite' } },
    },
  ];
  assert.deepEqual(
    items.templateItems(pattern, entries, 0, ENGLISH_TRANSLATE).map((entry) => [entry.index, entry.name]),
    [
      [0, 'Oda Deluxe Suite'],
      [1, 'Oda Lifestyle Suite'],
    ],
  );
  assert.deepEqual(
    items.templateItems(pattern, entries, 2, ENGLISH_TRANSLATE).map((entry) => [entry.index, entry.name]),
    [
      [2, 'Oda Deluxe Suite'],
      [3, 'ODA Lifestyle Suite'],
    ],
    'a title from the props wins over the slug',
  );
  assert.equal(items.templateItemName('/[...slug]', { route: '/', label: '/[...slug]', params: { slug: undefined } }, ENGLISH_TRANSLATE), 'Home');
  assert.equal(
    items.templateItemName('/docs/[...path]', { route: '/docs/guides/set-up', label: 'guides/set-up', params: { path: 'guides/set-up' } }, ENGLISH_TRANSLATE),
    'Set Up',
  );
});

// Goal (review): a folder's tick holds only the pages drawn under it. A folder that also holds a template or a
// utility page listed in another section cannot be ticked, so a deletion never takes pages the person did not see
// in it; its pages are ticked one by one and the deletion lists exactly those. A folded section's ticks fall away.
const selection = require('../../helpers/rendererModule')('src/features/pages/pageSelection.ts');

test('a folder with pages of another section is refused; its drawn pages are ticked and deleted one by one', () => {
  const pages = [page('index.astro', '/'), page('blog/a.astro', '/blog/a'), page('blog/[slug].astro', '/blog/[slug]'), page('docs/b.astro', '/docs/b')];
  const full = tree.buildPageTree(pages, []);
  const shown = sections.pagesSectionTree(full, NAMING);
  const index = selection.buildSectionedSelectionIndex(full, shown, ['blog/[slug].astro']);
  assert.equal(index.refused.get('blog/'), 'otherSections');
  assert.equal(index.refused.has('docs/'), false);
  assert.equal(index.refused.get('index.astro'), 'homepage');
  assert.equal(selection.toggleRow(index, new Set(), 'blog/').size, 0, 'the refused folder takes no tick');
  const rows = [...selection.visibleTreeRows(shown, { entries: [] }, new Set()), { key: 'blog/[slug].astro', kind: 'page' }];
  assert.ok(
    !rows.some((row) => row.key === 'blog/[slug].astro' && index.children.get('blog/')?.includes(row.key)),
    'the template is no child of the folder row',
  );
  let ticked = selection.toggleRow(index, new Set(), 'blog/a.astro');
  assert.equal(ticked.has('blog/'), false, 'ticking every drawn page does not tick the folder');
  assert.deepEqual(selection.selectionTargets(ticked), { pages: ['blog/a.astro'], folders: [] });
  ticked = selection.selectAllRows(index, new Set(), rows);
  assert.deepEqual(selection.selectionTargets(ticked), { pages: ['blog/[slug].astro', 'blog/a.astro'], folders: ['docs'] });
  // The CMS section folded: its page is no longer drawn, so its tick is dropped.
  const folded = selection.buildSectionedSelectionIndex(full, shown, []);
  assert.deepEqual(selection.selectionTargets(selection.pruneSelection(folded, ticked)), { pages: ['blog/a.astro'], folders: ['docs'] });
});

// Goal (review): reordering a level keeps the pages.json entries of its rows listed elsewhere (templates, utility
// pages, folders of templates only), after the rows that were moved.
test('reordering the drawn rows keeps the entries of the level’s other rows', () => {
  const { reorderPageEntries } = require('../../helpers/rendererModule')('shared/properties/pageOrder.ts');
  const order = { version: 1, entries: ['b.astro', '[slug].astro', 'a.astro', 'legal/', 'gone.astro'] };
  const next = reorderPageEntries(order, ['b.astro', 'a.astro'], { source: 'a.astro', target: 'b.astro', position: 'before' }, [
    'b.astro',
    'a.astro',
    '[slug].astro',
    'legal/',
  ]);
  assert.deepEqual(next.entries, ['a.astro', 'b.astro', '[slug].astro', 'legal/']);
  const plain = reorderPageEntries(order, ['b.astro', 'a.astro'], { source: 'a.astro', target: 'b.astro', position: 'before' });
  assert.deepEqual(plain.entries, ['a.astro', 'b.astro'], 'without the level, the old behaviour');
});
