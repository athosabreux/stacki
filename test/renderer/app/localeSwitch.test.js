// Goal: choosing another language in the title bar opens the same page in it, or says the site has none, on a site
// that builds every language from one file behind `[...lang]/`. The reported bug: on `/en`, choosing German answered
// "this page has no German version" and stayed on English, because `/` fitted no route pattern.
// Method: the real switch (src/app/shell/localeSwitch.ts) with the site's languages in the real store, a shell view
// of plain values, and the dev server's entry list answered by a stub at the preload boundary. Each transition a
// person makes is driven: home, a page, a template's entry, both ways round; a page one language lacks; a template
// that is not on the canvas (asked for its entries first); no dev server; and two choices in a row, of which only
// the last is answered.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { repoPath, ROOT } = require('../../helpers/sources');

const bundle = repoPath('node_modules/.stacki-test/locale-switch.cjs');
fs.mkdirSync(path.dirname(bundle), { recursive: true });
buildSync({
  stdin: {
    contents: `export { switchCanvasLocale } from './src/app/shell/localeSwitch';
    export { setCanvasSite } from './src/features/siteLocales/canvasLocales';
    export { routeInLocale } from './src/features/siteLocales/siteLocales';`,
    resolveDir: ROOT,
    loader: 'ts',
  },
  outfile: bundle,
  bundle: true,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
});
const { switchCanvasLocale, setCanvasSite, routeInLocale } = require(bundle);

const page = (name, route) => ({ name, route, path: `/site/src/pages/${name}` });
const HOME = page('[...lang]/index.astro', '/[...lang]');
const ABOUT = page('[...lang]/about.astro', '/[...lang]/about');
const SUITE = page('[...lang]/apartment/[slug].astro', '/[...lang]/apartment/[slug]');
const OTHER = page('[...lang]/[seite].astro', '/[...lang]/[seite]');
const KIT = page('kit.astro', '/kit');
const PAGES = [KIT, OTHER, SUITE, ABOUT, HOME];
const DE = { code: 'de', folder: 'de' };
const EN = { code: 'en', folder: 'en' };
const site = (trailingSlash) => ({ locales: [DE, EN], defaultCode: 'de', prefixDefault: false, base: '', trailingSlash });
const entry = (route) => ({ params: {}, props: undefined, route, label: route });

// What the shell holds while a page is on the canvas, and what the switch did about a choice.
function shell(shown, routes, overrides = {}) {
  return {
    scan: { pages: PAGES },
    editStack: [],
    currentPage: shown,
    dynamicPaths: routes.map(entry),
    devUrl: 'http://localhost:4321',
    project: { path: '/site' },
    ...overrides,
  };
}
function choose(view, from, target, slashes = 'ignore') {
  const done = [];
  switchCanvasLocale(routeInLocale(from, site(slashes), target), {
    view: () => view,
    follow: (_view, route) => done.push(['follow', route]),
    missing: () => done.push(['missing']),
  });
  return done;
}
// The stubs answer in microtasks, so by the next task every answer has been taken: a boundary, not a pause.
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test('the same page opens in the other language: home, a page and a template entry, both ways round', (context) => {
  setCanvasSite(site('ignore'));
  context.after(() => setCanvasSite(undefined));
  const home = shell(HOME, ['/', '/en']);
  assert.deepEqual(choose(home, '/en', DE), [['follow', '/']], 'English home back to German home (the reported bug)');
  assert.deepEqual(choose(home, '/', EN), [['follow', '/en']]);
  const about = shell(ABOUT, ['/about', '/en/about']);
  assert.deepEqual(choose(about, '/en/about', DE), [['follow', '/about']]);
  assert.deepEqual(choose(about, '/about', EN), [['follow', '/en/about']]);
  const suite = shell(SUITE, ['/apartment/one', '/en/apartment/one', '/apartment/two']);
  assert.deepEqual(choose(suite, '/en/apartment/one', DE), [['follow', '/apartment/one']]);
  assert.deepEqual(choose(suite, '/apartment/one', EN), [['follow', '/en/apartment/one']]);
  assert.deepEqual(choose(suite, '/apartment/two', EN), [['missing']], 'an entry English lacks');
  // A site that writes every address with a closing slash.
  const slashed = shell(HOME, ['/', '/en/']);
  assert.deepEqual(choose(slashed, '/en/', DE, 'always'), [['follow', '/']]);
  assert.deepEqual(choose(slashed, '/', EN, 'always'), [['follow', '/en/']]);
  // Entries not read yet: the address is opened as a followed link is.
  assert.deepEqual(choose(shell(ABOUT, []), '/about', EN), [['follow', '/en/about']]);
});

test('a template that is not on the canvas is asked for its entries before it is opened', async (context) => {
  setCanvasSite(site('ignore'));
  const asked = [];
  let answer = { entries: [entry('/imprint'), entry('/en/imprint')] };
  globalThis.window = {
    avb: {
      dynamicPaths: async (payload) => {
        asked.push(payload.pagePath);
        return answer;
      },
    },
  };
  context.after(() => {
    setCanvasSite(undefined);
    delete globalThis.window;
  });
  // `/kit` has no English page of its own, and `/en/kit` fits `/[...lang]/[seite]`: only that template's entries know.
  const kit = shell(KIT, []);
  const refused = choose(kit, '/kit', EN);
  assert.deepEqual(refused, [], 'nothing is decided before the entries arrive');
  await settled();
  assert.deepEqual(asked, [OTHER.path]);
  assert.deepEqual(refused, [['missing']], 'the site builds no /en/kit');
  answer = { entries: [entry('/en/kit')] };
  const opened = choose(kit, '/kit', EN);
  await settled();
  assert.deepEqual(opened, [['follow', '/en/kit']], 'a listed entry opens');
  // A template that could not be asked (no entries, or the request failed) is opened: the site answers.
  answer = { entries: [], error: 'getStaticPaths threw' };
  const unknown = choose(kit, '/kit', EN);
  await settled();
  assert.deepEqual(unknown, [['follow', '/en/kit']]);
  globalThis.window.avb.dynamicPaths = async () => {
    throw new Error('no dev server');
  };
  const failed = choose(kit, '/kit', EN);
  await settled();
  assert.deepEqual(failed, [['follow', '/en/kit']]);
  // Without a dev server nothing can be asked.
  const before = asked.length;
  assert.deepEqual(choose(shell(KIT, [], { devUrl: undefined }), '/kit', EN), [['follow', '/en/kit']]);
  assert.equal(asked.length, before);
});

test('of two choices in a row only the last is answered, with the shell as it is then', async (context) => {
  setCanvasSite(site('ignore'));
  const pending = [];
  globalThis.window = { avb: { dynamicPaths: () => new Promise((resolve) => pending.push(resolve)) } };
  context.after(() => {
    setCanvasSite(undefined);
    delete globalThis.window;
  });
  const done = [];
  let view = shell(KIT, []);
  const host = { view: () => view, follow: (seen, route) => done.push(['follow', route, seen]), missing: () => done.push(['missing']) };
  switchCanvasLocale('/en/kit', host);
  switchCanvasLocale('/en/other', host);
  const later = shell(KIT, []);
  view = later;
  // The first answer arrives last, and says "missing"; the second said "listed".
  pending[1]({ entries: [entry('/en/other')] });
  await settled();
  pending[0]({ entries: [entry('/en/other')] });
  await settled();
  assert.deepEqual(done, [['follow', '/en/other', later]]);
});

test('a site in one language, or one whose languages are not read yet, reads a language parameter as any parameter', () => {
  setCanvasSite(undefined);
  // `/` still opens the home template: a rest parameter may take nothing, whatever it is called.
  assert.deepEqual(choose(shell(HOME, ['/', '/en']), '/en', DE), [['follow', '/']]);
});

test('a page with no page and no template in the other language is said to be missing', () => {
  setCanvasSite(site('ignore'));
  const view = { ...shell(KIT, []), scan: { pages: [KIT] } };
  assert.deepEqual(choose(view, '/kit', EN), [['missing']]);
  setCanvasSite(undefined);
});
