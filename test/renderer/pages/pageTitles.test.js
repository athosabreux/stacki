// Goal: a page is called by its own name, as in Webflow where a page's Name is apart from its SEO title: the name a
// person gave it (`.stacki/pages.json`), else one made from its file. The title a page sends to search engines is
// never its name. A folder that only stands for the site's language (`[...lang]`, `en`) names nothing: the page at a
// language's root is Home, and a template under it is named after the next folder, or after its own parameter.
// Methodology: exercise the label helpers on literal file names, with and without given names and language folders,
// the naming store the lists read, and the live-scan title updates, which still keep a page's title for SEO.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../helpers/rendererModule');
const { buildPageTree } = load('src/features/pages/pageTree.ts');
const {
  pageDisplayName,
  pageDisplayLabel,
  pageDefaultLabel,
  pageFolderLabel,
  pageFolderDisplayName,
  localeFolderOf,
  pageDisplayPath,
  pageDisplayRoute,
  NO_PAGE_NAMING,
} = load('src/lib/pageName.ts');
const { updatePageTitle } = load('src/features/pages/usePageTitles.ts');
const { PageSearchPath } = load('src/features/pages/PageSearchPath.tsx');
const { renderToStaticMarkup } = require('react-dom/server');
const { JSDOM } = require('jsdom');

const page = (name, title) => ({ path: `/site/src/pages/${name}`, name, route: '/', title });
const GERMAN = (key, values) => ({ 'ui.page.home': 'Startseite', 'ui.page.template': `${values?.name}-Vorlage` })[key] ?? key;
const naming = (names, folders = []) => ({ names, locales: { folders } });

test('Home is the root index page, whatever title its layout gives; a folder’s index is called what the folder is', () => {
  for (const name of ['index.astro', 'index.md', 'index.mdx']) {
    assert.equal(pageDisplayName(page(name, 'Site title')), 'Home');
    assert.equal(pageDisplayName(page(name)), 'Home');
    assert.equal(pageDisplayName(page(`blog/${name}`, 'Our Blog | Example Ltd')), 'Blog');
    assert.equal(pageDisplayName(page(`blog/news-items/${name}`)), 'News Items');
  }
  assert.equal(pageDisplayLabel(page('index.astro'), GERMAN, NO_PAGE_NAMING), 'Startseite', 'Home is a word of the interface');
});

test('a page is named after its file, never after its SEO title', () => {
  for (const [name, label] of [
    ['about.astro', 'About'],
    ['early-access.astro', 'Early Access'],
    ['kit.astro', 'Kit'],
    ['faq.md', 'Faq'],
    ['404.astro', '404'],
    ['about/our_story.astro', 'Our Story'],
    ['Team.astro', 'Team'],
    ['über-uns.astro', 'Über Uns'],
  ]) {
    assert.equal(pageDisplayName(page(name, 'Component Kit – Example Ltd')), label, name);
  }
  const about = page('about/story.astro', 'Our Story');
  const tree = buildPageTree([about], []);
  assert.equal(tree.directories.get('about').pages[0].base, 'story.astro', 'the file identity is untouched');
});

test('a name a person gave wins everywhere, and is the page’s or the folder’s alone', () => {
  const given = naming({ 'about.astro': 'Über uns', 'index.astro': 'Start', 'blog/': 'Journal', 'blog/[slug].astro': 'Article' });
  assert.equal(pageDisplayName(page('about.astro', 'SEO'), given), 'Über uns');
  assert.equal(pageDisplayName(page('index.astro'), given), 'Start', 'the homepage can be named too');
  assert.equal(pageDisplayName(page('blog/[slug].astro'), given), 'Article');
  assert.equal(pageFolderLabel('blog', given), 'Journal');
  assert.equal(pageDisplayName(page('blog/index.astro'), given), 'Journal', 'a folder’s own page is called what the folder is');
  assert.equal(pageDisplayName(page('blog/[...rest].astro'), given), 'Journal Template', 'and a template is named after it');
  assert.equal(pageDisplayName(page('about/index.astro'), given), 'About', 'a page’s name is not its folder’s');
  assert.equal(pageDisplayName(page('contact.astro'), given), 'Contact');
  assert.equal(
    pageDefaultLabel('about.astro', (key) => key, given),
    'About',
    'the default is what the name field offers back',
  );
  // Keys an object has of its own accord are not names.
  assert.equal(pageFolderLabel('constructor', NO_PAGE_NAMING), 'Constructor');
  assert.equal(pageDisplayName(page('toString.astro')), 'ToString');
});

test('dynamic page labels describe the parent collection without renaming its source', () => {
  for (const [name, label] of [
    ['spiritual-development-courses/[slug].astro', 'Spiritual Development Courses Template'],
    ['campus/[slug].astro', 'Campus Template'],
    ['blog/news-items/[...slug].astro', 'News Items Template'],
    ['[slug].astro', 'Slug Template'],
    ['[...path].astro', 'Path Template'],
    ['[area]/[slug].astro', 'Area Template'],
    ['[area]/index.astro', 'Area Template'],
  ]) {
    const template = page(name, 'Shared layout title');
    const before = { ...template };
    assert.equal(pageDisplayName(template), label);
    assert.deepEqual(template, before);
    const tree = buildPageTree([template], []);
    assert.ok(tree);
    assert.equal(template.name, name);
  }
  assert.equal(pageDisplayLabel(page('apartment/[slug].astro'), GERMAN, NO_PAGE_NAMING), 'Apartment-Vorlage');
});

test('a folder that only stands for the site’s language names nothing', () => {
  // One page file for every language, behind a parameter: no config is needed to know what the folder is.
  for (const folder of ['[...lang]', '[lang]', '[locale]', '[...locale]']) {
    assert.equal(pageDisplayName(page(`${folder}/index.astro`)), 'Home', folder);
    assert.equal(pageDisplayName(page(`${folder}/about.astro`)), 'About', folder);
    assert.equal(pageDisplayLabel(page(`${folder}/[seite].astro`), GERMAN, NO_PAGE_NAMING), 'Seite-Vorlage', folder);
    assert.equal(pageDisplayName(page(`${folder}/apartment/[slug].astro`)), 'Apartment Template', folder);
    assert.equal(pageDisplayName(page(`${folder}/[bereich]/[slug].astro`)), 'Bereich Template', folder);
    assert.equal(pageDisplayName(page(`${folder}/apartment/index.astro`)), 'Apartment', folder);
    assert.equal(localeFolderOf(`${folder}/about.astro`, NO_PAGE_NAMING), folder);
    assert.equal(localeFolderOf(folder, NO_PAGE_NAMING), folder, 'the folder itself is the one not drawn');
  }
  // A folder named after a language is one only on a site whose config names that language.
  const site = naming({}, ['en', 'pt-BR']);
  assert.equal(pageDisplayName(page('en/index.astro'), site), 'Home');
  assert.equal(pageDisplayName(page('EN/about.astro'), site), 'About');
  assert.equal(pageDisplayName(page('pt-br/[slug].astro'), site), 'Slug Template');
  assert.equal(pageDisplayName(page('en/index.astro')), 'En', 'without the config it is an ordinary folder');
  assert.equal(pageDisplayName(page('de/index.astro'), site), 'De', 'another language’s code is an ordinary folder');
  assert.equal(pageDisplayName(page('en.astro'), site), 'En', 'a page file is never a language folder');
  // Only the first folder: Astro puts the language first in an address.
  assert.equal(pageDisplayName(page('docs/en/index.astro'), site), 'En');
  assert.equal(pageDisplayName(page('docs/[lang]/index.astro')), 'Lang Template');
  assert.equal(localeFolderOf('docs/en/intro.astro', site), undefined);
  assert.equal(localeFolderOf('index.astro', site), undefined);
  // A parameter by another name is no language.
  assert.equal(pageDisplayName(page('[slug]/index.astro')), 'Slug Template');
  // A given name still wins under a language folder, by the page's real path.
  assert.equal(pageDisplayName(page('[...lang]/index.astro'), naming({ '[...lang]/index.astro': 'Start' })), 'Start');
});

test('where a page is shown to be leaves the language folder out; a real address keeps it', () => {
  const site = naming({}, ['en']);
  assert.equal(pageDisplayPath('[...lang]/apartment', NO_PAGE_NAMING), 'apartment');
  assert.equal(pageDisplayPath('en/blog', site), 'blog');
  assert.equal(pageDisplayPath('blog/en', site), 'blog/en');
  assert.equal(pageDisplayPath('blog', site), 'blog');
  const route = (name, path) => pageDisplayRoute({ name, route: path }, site);
  assert.equal(route('[...lang]/index.astro', '/[...lang]'), '/');
  assert.equal(route('[...lang]/about.astro', '/[...lang]/about'), '/about');
  assert.equal(route('[...lang]/apartment/[slug].astro', '/[...lang]/apartment/[slug]'), '/apartment/[slug]');
  assert.equal(route('en/about.astro', '/en/about'), '/en/about', 'a folder named after a language is part of the address');
  assert.equal(route('about.astro', '/about'), '/about');
  assert.equal(route('[...lang]/about.astro', '/somewhere/else'), '/somewhere/else', 'a route that does not start with the folder is shown as it is');
});

test('names made from file and folder names', () => {
  assert.equal(pageFolderDisplayName('early-access'), 'Early Access');
  assert.equal(pageFolderDisplayName('[bereich]'), 'Bereich');
  assert.equal(pageFolderDisplayName('[...slug]'), 'Slug');
  assert.equal(pageFolderDisplayName('news_items'), 'News Items');
  assert.equal(pageFolderDisplayName('---'), '---', 'a name of separators alone is shown as it is');
  assert.throws(() => pageDisplayName(page('../escape.astro')), /relative path segments/);
});

test('the naming store tells its readers of a change, and only of a change', () => {
  const store = load('src/lib/pageNamingStore.ts');
  assert.deepEqual(store.currentPageNaming(), { names: {}, locales: { folders: [] } });
  store.setPageNames({ 'about.astro': 'Über uns' });
  store.setPageLocales({ folders: ['en'] });
  const first = store.currentPageNaming();
  assert.deepEqual(first, { names: { 'about.astro': 'Über uns' }, locales: { folders: ['en'] } });
  store.setPageNames({ 'about.astro': 'Über uns' });
  store.setPageLocales({ folders: ['en'] });
  assert.equal(store.currentPageNaming(), first, 'equal content keeps the value, so nothing is drawn again');
  store.setPageNames({});
  assert.deepEqual(store.currentPageNaming(), { names: {}, locales: { folders: ['en'] } }, 'the two sources do not overwrite each other');
});

test('live title changes and removal update only the matching scan page, and never its name', () => {
  const about = page('about.astro', 'About');
  const other = page('other.astro', 'Other');
  const scan = { pages: [about, other], pageFolders: [], layouts: [], components: [] };
  const edited = updatePageTitle(scan, about.path, 'About us | Example Ltd');
  assert.equal(edited.pages[0].title, 'About us | Example Ltd');
  assert.equal(pageDisplayName(edited.pages[0]), 'About');
  assert.equal(edited.pages[0].name, about.name);
  assert.equal(edited.pages[1], other);
  assert.equal(updatePageTitle(edited, about.path, 'About us | Example Ltd'), edited);
  assert.equal(updatePageTitle(edited, '/deleted.astro', 'Deleted'), edited);
  assert.equal(updatePageTitle(edited, about.path, undefined).pages[0].title, undefined);
});

test('path highlights preserve original text and treat search punctuation literally', () => {
  for (const [path, query, matches] of [
    ['/about/beliefs', 'about', ['about']],
    ['/ABOUT/aboutness', ' about ', ['ABOUT', 'about']],
    ['/events/[slug]', '[slug]', ['[slug]']],
    ['/one.two', '.', ['.']],
    ['/about/beliefs', 'missing', []],
    ['/about/beliefs', ' ', []],
    ['/<script>/about', '<script>', ['<script>']],
  ]) {
    const dom = new JSDOM(renderToStaticMarkup(PageSearchPath({ path, query })));
    const element = dom.window.document.querySelector('.page-search-path');
    assert.equal(element.textContent, path);
    assert.deepEqual(
      [...element.querySelectorAll('mark')].map((mark) => mark.textContent),
      matches,
    );
    assert.equal(element.querySelector('script') === null, true);
    dom.window.close();
  }
  const long = 'x'.repeat(5_000);
  const dom = new JSDOM(renderToStaticMarkup(PageSearchPath({ path: `/${long}`, query: long })));
  assert.equal(dom.window.document.querySelector('mark').textContent, long, 'a search of any length is marked');
  dom.window.close();
});
