// Goal: the Variables panel arranges stylesheets the way Webflow arranges variable collections. A file is named by
// `@collection` (or a "Collection: X" heading) in its top comment, else by its file name in words, and sorted by
// `@order`; rules that are modes of one theme name their columns "Base" and "Dark" and keep their comment headings;
// a `@media` width rule that only redefines a group's names is that group's breakpoint column (Tablet, Mobile
// landscape, Mobile); and a rule only an element reads is marked local.
// Methodology: each case writes small stylesheets to a temporary project and reads them through the same
// `readVariables` the panel calls; the pure helpers are checked on their own inputs.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readVariables } from '#dist/electron/project/cssVars.js';
import { breakpointOf, collectionOf, humanizedFileName, isLocalRule, modeLabels } from '#dist/electron/project/cssVarCollections.js';

function project(context: TestContext, files: Readonly<Record<string, string>>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-collections-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  return root;
}

const rule = (...selectors: string[]) => ({ selector: selectors.join(', '), selectors });

test('a collection is named by its top comment, else by its file name in words', () => {
  assert.deepEqual(collectionOf('/* @collection Primitives @order 1 */\n:root { --a: 1; }', 'primitives.css'), { title: 'Primitives', order: 1 });
  assert.deepEqual(collectionOf('/* ====\n   Collection: Brand colors\n   ==== */\n:root {}', 'x.css'), { title: 'Brand colors' });
  assert.deepEqual(collectionOf('/* licence */\n/* @order 3 */\n:root {}', 'rec-sections.css'), { title: 'Rec sections', order: 3 });
  assert.deepEqual(collectionOf(':root { /* @collection Not on top */ --a: 1; }', 'base.css'), { title: 'Base' }, 'only comments before the first rule count');
  assert.equal(humanizedFileName('baseStyles.css'), 'Base Styles');
  assert.equal(humanizedFileName('design_tokens.module.css'), 'Design tokens module');
});

test('collections sort by @order, the rest keep their place, and like names are told apart by folder', (context) => {
  const root = project(context, {
    'src/styles/a-extra.css': ':root { --extra: 1; }',
    'src/styles/theme.css': ':root { --old: 1; }',
    'src/styles/tokens/theme.css': '/* @collection Theme @order 2 */\n:root { --text: #000; }',
    'src/styles/tokens/primitives.css': '/* @collection Primitives @order 1 */\n:root { --white: #fff; }',
  });
  const titles = readVariables(root).files.map((file) => file.title);
  assert.deepEqual(titles, ['Primitives', 'Theme (tokens)', 'A extra', 'Theme (styles)']);
});

test('modes are named Base and Dark, and a mode table keeps its comment headings', (context) => {
  const root = project(context, {
    'src/styles/theme.css': `:root,
.color-mode-base {
  /* Text */
  --text: #000;
  --text-muted: #666;

  /* Background */
  --background: #fff;
}
.color-mode-dark,
:root[data-theme="dark"] {
  /* Text */
  --text: #fff;
  --text-muted: #aaa;

  /* Background */
  --background: #000;
  --background-raised: #111;
}
`,
  });
  const [group] = readVariables(root).files[0]?.groups ?? [];
  assert.ok(group);
  assert.equal(group.kind, 'modes');
  assert.deepEqual(
    group.columns.map((column) => column.label),
    ['Base', 'Dark'],
  );
  assert.equal(group.label, 'Color mode', 'the group is still named for what its modes share');
  assert.deepEqual(
    group.blocks.map((block) => [block.title, block.rows.map((row) => row.name)]),
    [
      ['Text', ['--text', '--text-muted']],
      ['Background', ['--background', '--background-raised']],
    ],
  );
  assert.ok(
    group.blocks.every((block) => block.titleStart === undefined),
    'a heading several rules repeat is shown, not renamed in one of them',
  );
});

test('mode words: classes lose what they share, an attribute gives its value, the page root is Base', () => {
  assert.deepEqual(modeLabels([rule('.theme-light'), rule('.theme-dark'), rule('.theme-brand')]), ['Light', 'Dark', 'Brand']);
  assert.deepEqual(modeLabels([rule(':root'), rule('[data-theme="dark"]')]), ['Base', 'Dark']);
  assert.deepEqual(modeLabels([rule(':root', '.light'), rule('.dark')]), ['Light', 'Dark'], 'a class of its own wins over :root');
  assert.equal(modeLabels([rule('.card:hover'), rule('.card')]), undefined, 'no mode word: the caller keeps its labels');
});

test('a @media width override is a breakpoint column of the rule it overrides', (context) => {
  const root = project(context, {
    'src/styles/layout.css': `:root {
  /* Grid */
  --grid-gap: 1vw;
  --padding: 2rem;
}
@media screen and (max-width: 478px) {
  :root { --grid-gap: 2.5vw; }
}
@media screen and (max-width: 991px) {
  :root { --grid-gap: 1.5vw; }
}
@media screen and (max-width: 767px) {
  :root { --grid-gap: 2vw; }
}
@media (min-width: 1280px) {
  :root { --grid-gap: 0.8vw; }
}
@media (prefers-reduced-motion: reduce) {
  :root { --grid-gap: 0; }
}
@media (max-width: 600px) {
  :root { --not-in-base: 1; }
}
`,
  });
  const groups = readVariables(root).files[0]?.groups ?? [];
  const [base, ...rest] = groups;
  assert.ok(base);
  assert.deepEqual(
    base.columns.map((column) => [column.label, column.breakpoint]),
    [
      ['Base', undefined],
      ['≥ 1280px', 'min-1280'],
      ['Tablet', 'tablet'],
      ['Mobile landscape', 'mobileLandscape'],
      ['Mobile', 'mobile'],
    ],
  );
  const gap = base.blocks.flatMap((block) => block.rows).find((row) => row.name === '--grid-gap');
  assert.deepEqual(
    gap?.cells.map((cell) => cell?.value),
    ['1vw', '0.8vw', '1.5vw', '2vw', '2.5vw'],
  );
  assert.deepEqual(
    gap?.cells.map((cell) => cell?.breakpoint),
    [undefined, 'min-1280', 'tablet', 'mobileLandscape', 'mobile'],
  );
  const padding = base.blocks.flatMap((block) => block.rows).find((row) => row.name === '--padding');
  assert.deepEqual(
    padding?.cells.map((cell) => cell?.value),
    ['2rem', undefined, undefined, undefined, undefined],
    'a name no breakpoint redefines has empty breakpoint cells',
  );
  assert.equal(rest.length, 2, 'a query that is not a width, and a rule declaring a name the base lacks, stay groups of their own');
  const ids = base.columns.map((column) => column.id);
  assert.equal(new Set(ids).size, ids.length, 'every column of the group has its own id');
});

test('breakpoints are Webflow’s where the width fits one, else the width itself', () => {
  assert.equal(breakpointOf(['@media screen and (max-width: 991px)'])?.id, 'tablet');
  assert.equal(breakpointOf(['@media screen and (max-width: 767px)'])?.id, 'mobileLandscape');
  assert.equal(breakpointOf(['@media screen and (max-width: 479px)'])?.id, 'mobile');
  assert.equal(breakpointOf(['@media (max-width: 1199px)'])?.label, '≤ 1199px');
  assert.equal(breakpointOf(['@media (max-width: 47.9375em)'])?.id, 'mobileLandscape', 'an em is 16px in a media query');
  assert.equal(breakpointOf(['@media (min-width: 768px) and (max-width: 991px)']), undefined);
  assert.equal(breakpointOf(['@supports (display: grid)']), undefined);
  assert.equal(breakpointOf(['@media (max-width: 991px)', '.card']), undefined);
});

test('a rule only an element reads is local; the page root and its modes are not', (context) => {
  assert.equal(isLocalRule(rule('.hero-home_thumbs')), true);
  assert.equal(isLocalRule(rule('.rec-karte:nth-child(5n + 2)')), true);
  assert.equal(isLocalRule(rule('.dark .card')), true, 'cards inside a mode are cards');
  for (const global of [':root', 'html', ':host', '.dark', '.theme-light', '.color-mode-base', '[data-theme="dark"]', ':root[data-theme="dark"]']) {
    assert.equal(isLocalRule(rule(global)), false, global);
  }
  const root = project(context, {
    'src/styles/sections.css': '@media (max-width: 991px) { .hero-home_thumbs { --hero-thumbs-width: 40%; } }\n.hero { --hero-gap: 1rem; }',
    'src/styles/tokens.css': ':root { --a: 1; }\n.card { --card-pad: 1rem; }',
    // A component's own `<style>` is listed only while it is open, so its element variables are never hidden as local.
    'src/components/Card.astro': '<style>.card { --card-gap: 8px; }</style>\n<div class="card" />\n',
  });
  const files = readVariables(root).files;
  assert.deepEqual(
    files.map((file) => [file.title, file.groups.map((group) => group.local === true)]),
    [
      ['Sections', [true, true]],
      ['Tokens', [false, true]],
      ['components/Card.astro', [false]],
    ],
  );
});
