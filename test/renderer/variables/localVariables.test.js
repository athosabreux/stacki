// Goal: the Variables panel hides variables only an element reads (`local` groups) until "Show local variables" is on:
// a file of nothing but local groups leaves the list, a mixed file lists only its other groups and counts only them,
// a broken file always stays, each group keeps its index in its file (what a selection names), and the choice is
// remembered per project and survives bad storage.
// Methodology: run the real module (src/features/variables/localVariables.ts) through the app's bundler and check it
// on hand-made files shaped like the panel's snapshot.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../helpers/rendererModule');
const local = load('src/features/variables/localVariables.ts');

const cell = (name) => ({ name, value: '1', file: 'a.css', selector: ':root', valueStart: 0, valueEnd: 1, line: 1, column: '0' });
const group = (label, names, extra = {}) => ({
  kind: 'single',
  label,
  columns: [],
  blocks: [{ kind: 'rows', title: undefined, rows: names.map((name) => ({ label: name, name, cells: [cell(name)] })) }],
  ...extra,
});
const memoryStorage = () => {
  const items = new Map();
  return { getItem: (key) => items.get(key), setItem: (key, value) => items.set(key, String(value)) };
};

const tokens = { rel: 'tokens.css', name: 'tokens.css', count: 3, groups: [group(':root', ['--a', '--b']), group('Hero', ['--hero-w'], { local: true })] };
const helpers = { rel: 'sections.css', name: 'sections.css', count: 1, groups: [group('Hero', ['--x'], { local: true })] };
const broken = { rel: 'broken.css', name: 'broken.css', error: 'Unreadable', groups: [] };

test('hidden local groups leave the list; a mixed file counts only what it lists; a broken file stays', () => {
  const listed = local.filesWithLocalChoice([tokens, helpers, broken], 'hidden');
  assert.deepEqual(
    listed.map((file) => [file.rel, file.count]),
    [
      ['tokens.css', 2],
      ['broken.css', undefined],
    ],
  );
  assert.equal(local.filesWithLocalChoice([tokens, helpers, broken], 'shown').length, 3, 'shown, every file is listed as it is');
  assert.ok(local.hasLocalVariables([tokens]));
  assert.ok(!local.hasLocalVariables([broken]), 'no switch where nothing is local');
});

test('a listed group keeps its index in its file', () => {
  const reordered = { ...tokens, groups: [tokens.groups[1], tokens.groups[0]] };
  assert.deepEqual(
    local.shownGroups(reordered, 'hidden').map((entry) => [entry.group.label, entry.index]),
    [[':root', 1]],
  );
  assert.deepEqual(
    local.shownGroups(reordered, 'shown').map((entry) => entry.index),
    [0, 1],
  );
});

test('the choice is remembered per project, off by default, and survives bad storage', () => {
  const storage = memoryStorage();
  assert.equal(local.loadLocalVariables('/a', storage), 'hidden');
  local.saveLocalVariables('/a', 'shown', storage);
  assert.equal(local.loadLocalVariables('/a', storage), 'shown');
  assert.equal(local.loadLocalVariables('/b', storage), 'hidden', 'another project keeps its own');
  storage.setItem(local.LOCAL_VARIABLES_KEY, JSON.stringify([['/a', 'maybe']]));
  assert.equal(local.loadLocalVariables('/a', storage), 'hidden', 'an unknown choice reads as hidden');
  storage.setItem(local.LOCAL_VARIABLES_KEY, '{not json');
  assert.equal(local.loadLocalVariables('/a', storage), 'hidden');
});
