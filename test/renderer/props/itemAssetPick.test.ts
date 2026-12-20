// Goal: an image inside a list or object prop takes a project file the way a single image prop does. A real page wrote
// `slides={[{ image: hero1, alt: txt("alt.hero1") }, …]}` for `slides?: { image: ImageMetadata; alt: string }[]`, with
// the pictures imported at the top, and the list editor refused every file from src/ ("A list item's image is a URL").
// A pick must now write the field inside the literal and the frontmatter import as one edit: a file already imported
// reuses its import, a new one is imported under a name clear of every name the page declares, and an import the
// replaced picture leaves unused goes, unless something else on the page still names it (as for a single prop).
// The component's type must say the field is an image (`ImageMetadata` reached the list editor as `type: 'other'`
// with nothing else), and decide whether the import or its `.src` is written.
// Method: the pure pieces, bundled through the renderer's bundler: the literal rewrite and the target of a nested
// field (itemAssetTarget.ts), the host's gesture (itemAssetPick.ts) applied to a page model the real parser reads
// from an ODA-like page, and the prop model's schema (readPropModel, schemaFieldsOf) of an ODA-like component, read
// by the list editor's shape reader (listItemShape.ts). No window is opened: the editor only hands these the target.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { parsePage } from '#dist/electron/parse/astroParser.js';
import { readPropModel } from '#dist/electron/parse/propModel/readPropModel.js';
import { schemaFieldsOf } from '#dist/shared/properties/propModelSchema.js';
import type * as TargetModule from '../../../src/features/props/itemAssetTarget.ts';
import type * as PickModule from '../../../src/app/model/itemAssetPick.ts';
import type * as ShapeModule from '../../../src/features/props/listItemShape.ts';
import type { EditorModel } from '../../../src/editor/pageView.ts';
import type * as PageNodeModule from '../../../shared/page/pageNode.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isTarget = (value: unknown): value is typeof TargetModule => isRecord(value) && typeof value['literalWithCode'] === 'function';
const isPick = (value: unknown): value is typeof PickModule => isRecord(value) && typeof value['itemAssetGesture'] === 'function';
const isShape = (value: unknown): value is typeof ShapeModule => isRecord(value) && typeof value['itemShapeOf'] === 'function';
const isPageNode = (value: unknown): value is typeof PageNodeModule => isRecord(value) && typeof value['parsePageResult'] === 'function';

function load<T>(file: string, check: (value: unknown) => value is T): T {
  assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
  const loaded = loadRenderer(file);
  assert.ok(check(loaded), `${file} exports what this test calls`);
  return loaded;
}

const { literalWithCode, outerTarget, heldReference, itemAssetReference } = load('src/features/props/itemAssetTarget.ts', isTarget);
const { itemAssetGesture, propSnapshot } = load('src/app/model/itemAssetPick.ts', isPick);
const { itemShapeOf } = load('src/features/props/listItemShape.ts', isShape);
// The boundary parser from source, so the model carries the renderer's own types.
const { parsePageResult } = load('shared/page/pageNode.ts', isPageNode);

// The ODA page, cut to what matters: four slides, their imports, a const and a translation call.
// The alt keys name no import: the cleanup reads any whole word as a use (pageModelGestures.ts withPrunedImports), so
// `txt("alt.hero2")` would keep `hero2` imported, on purpose, as it would for a single prop.
const SLIDES = '[{ image: hero1, alt: txt("alt.first") }, { image: hero2, alt: txt("alt.second") }, { image: hero3, alt: txt("alt.third") }]';
function odaPage(extra = ''): string {
  return [
    '---',
    'import HeroHome from "../../components/sections/HeroHome.astro";',
    'import hero1 from "../../assets/images/hero-1.jpg";',
    'import hero2 from "../../assets/images/hero-2.jpg";',
    'import hero3 from "../../assets/images/hero-3.jpg";',
    'const terrasse = "taken by the page";',
    '---',
    `<HeroHome slides={${SLIDES}} />`,
    extra,
    '',
  ].join('\n');
}

function modelOf(source: string): EditorModel {
  // Through the boundary parser, as the renderer receives a page from main.
  const parsed = parsePageResult(parsePage(source));
  assert.ok(parsed.editable, 'the fixture page parses');
  return parsed.model;
}

function heroOf(model: EditorModel): { readonly id: string; readonly slides: string } {
  const node = model.nodes.find((each) => 'name' in each && each.name === 'HeroHome');
  assert.ok(node !== undefined && 'props' in node && node.props !== undefined, 'the page holds the hero');
  const slides = node.props['slides'];
  assert.ok(slides?.type === 'expr', 'the slides are code');
  return { id: node.id, slides: slides.value };
}

function pick(model: EditorModel, rel: string, spec: string, base = heroOf(model).slides, path: TargetModule.ItemPath = [1, 'image']): EditorModel {
  const gesture = itemAssetGesture(model, { nodeId: heroOf(model).id, propName: 'slides', base, path, reference: 'module', spec, rel });
  assert.ok(gesture !== undefined, `the pick of ${rel} is one edit`);
  return gesture.apply(model);
}

const importNames = (model: EditorModel): readonly string[] => model.imports.map((entry) => entry.name);

test('slide 2 takes a picture the page already imports: the import is reused and the one it replaced goes', () => {
  const after = pick(modelOf(odaPage()), 'src/assets/images/hero-3.jpg', '../../assets/images/hero-3.jpg');
  assert.equal(
    heroOf(after).slides,
    '[{ image: hero1, alt: txt("alt.first") }, { image: hero3, alt: txt("alt.second") }, { image: hero3, alt: txt("alt.third") }]',
  );
  // No second import of hero-3, and hero2 is named by nothing any more.
  assert.deepEqual(importNames(after), ['HeroHome', 'hero1', 'hero3']);
});

test('slide 2 then takes a picture not yet imported: it is imported under its own name, clear of every name taken', () => {
  const reused = pick(modelOf(odaPage()), 'src/assets/images/hero-3.jpg', '../../assets/images/hero-3.jpg');
  const added = pick(reused, 'src/assets/images/terrasse.jpg', '../../assets/images/terrasse.jpg');
  // `terrasse` is a const of the page, so the import takes the next free name.
  assert.match(heroOf(added).slides, /\{ image: terrasse2, alt: txt\("alt\.second"\) \}/);
  const entry = added.imports.find((each) => each.name === 'terrasse2');
  assert.deepEqual(entry && { name: entry.name, path: entry.path }, { name: 'terrasse2', path: '../../assets/images/terrasse.jpg' });
  assert.deepEqual(importNames(added), ['HeroHome', 'hero1', 'hero3', 'terrasse2']);
  // A name another import holds is not taken either: hero1.jpg (not hero-1.jpg) becomes hero12.
  const clash = pick(added, 'src/assets/photos/hero1.jpg', '../../assets/photos/hero1.jpg', heroOf(added).slides, [0, 'image']);
  assert.match(heroOf(clash).slides, /^\[\{ image: hero12, /);
  assert.ok(importNames(clash).includes('hero12'));
  // hero1 is named by nothing any more, so it goes, as a single prop's replaced import does.
  assert.ok(!importNames(clash).includes('hero1'));
});

test('an import the replaced picture leaves is kept while anything else on the page names it', () => {
  const after = pick(modelOf(odaPage('<img src={hero2.src} alt="" />')), 'src/assets/images/hero-1.jpg', '../../assets/images/hero-1.jpg');
  assert.match(heroOf(after).slides, /\{ image: hero1, alt: txt\("alt\.second"\) \}/);
  assert.deepEqual(importNames(after), ['HeroHome', 'hero1', 'hero2', 'hero3']);
});

test('the literal and the import are one gesture, so one undo step, and a reused import leaves the frontmatter alone', () => {
  const model = modelOf(odaPage('<img src={hero2.src} alt="" />'));
  const reuse = itemAssetGesture(model, {
    nodeId: heroOf(model).id,
    propName: 'slides',
    base: heroOf(model).slides,
    path: [1, 'image'],
    reference: 'module',
    spec: '../../assets/images/hero-3.jpg',
    rel: 'src/assets/images/hero-3.jpg',
  });
  // Nothing to import and nothing left unused: the prop's own stream, no frontmatter step.
  assert.equal(reuse?.stream, 'attribute:' + heroOf(model).id + ':slides');
  const fresh = itemAssetGesture(model, {
    nodeId: heroOf(model).id,
    propName: 'slides',
    base: heroOf(model).slides,
    path: [1, 'image'],
    reference: 'url',
    spec: '../../assets/images/garten.jpg',
    rel: 'src/assets/images/garten.jpg',
  });
  assert.ok(fresh !== undefined);
  // Joined (sequence): no stream of its own, one entry in the history.
  assert.equal(fresh.stream, undefined);
  const after = fresh.apply(model);
  assert.match(heroOf(after).slides, /\{ image: garten\.src, alt: txt\("alt\.second"\) \}/);
  assert.ok(importNames(after).includes('garten'));
});

test('a pick the literal cannot take, or on a node that is gone, is no edit', () => {
  const model = modelOf(odaPage());
  const base = { propName: 'slides', reference: 'module' as const, spec: '../../assets/images/x.jpg', rel: 'src/assets/images/x.jpg' };
  assert.equal(itemAssetGesture(model, { ...base, nodeId: 'gone', base: SLIDES, path: [1, 'image'] }), undefined);
  assert.equal(itemAssetGesture(model, { ...base, nodeId: heroOf(model).id, base: SLIDES, path: [7, 'image'] }), undefined);
  assert.equal(itemAssetGesture(model, { ...base, nodeId: heroOf(model).id, base: 'slidesFromElsewhere', path: [0, 'image'] }), undefined);
});

test('the literal rewrite reaches an item, an object prop, a field not written yet and a nested list', () => {
  assert.equal(literalWithCode('[{ image: a, alt: "A" }, { image: b }]', [1, 'image'], 'c'), '[{ image: a, alt: "A" }, { image: c }]');
  // An object prop is its own fields.
  assert.equal(literalWithCode('{ src: a, alt: "A" }', ['src'], 'b'), '{ src: b, alt: "A" }');
  // A field the item does not have yet is added after its others (a new item's first picture).
  assert.equal(literalWithCode('[{ alt: "" }]', [0, 'image'], 'hero'), '[{ alt: "", image: hero }]');
  assert.equal(literalWithCode('{}', ['src'], 'hero'), '{ src: hero }');
  // A list inside an item, and a group inside an item.
  assert.equal(
    literalWithCode('[{ title: "T", gallery: [{ src: a }, { src: b }] }]', [0, 'gallery', 1, 'src'], 'c'),
    '[{ title: "T", gallery: [{ src: a }, { src: c }] }]',
  );
  assert.equal(literalWithCode('[{ cover: { src: a, alt: "x" } }]', [0, 'cover', 'src'], 'b'), '[{ cover: { src: b, alt: "x" } }]');
  // Negative space: past the items, into words, into code, a name where an index belongs.
  assert.equal(literalWithCode('[{ image: a }]', [1, 'image'], 'b'), undefined);
  assert.equal(literalWithCode('[{ image: a }]', [-1, 'image'], 'b'), undefined);
  assert.equal(literalWithCode('[{ cover: "words" }]', [0, 'cover', 'src'], 'b'), undefined);
  assert.equal(literalWithCode('[{ gallery: list }]', [0, 'gallery', 0, 'src'], 'b'), undefined);
  assert.equal(literalWithCode('[{ image: a }]', ['image'], 'b'), undefined);
  assert.equal(literalWithCode('items', [0, 'image'], 'b'), undefined);
  assert.throws(() => literalWithCode('[{ image: a }]', [], 'b'), /a path names a value inside the literal/);
});

test('a nested field and a new item are targets of the literal around them', () => {
  // A list in item 0's `gallery`, as the nested editor would write it, seen from the outer list.
  const inner = { base: '[{ src: a }, { src: b }]', path: [1, 'src'], held: undefined };
  const outer = outerTarget({ base: '[{ title: "T", gallery: [] }]', path: [0, 'gallery'] }, inner);
  assert.deepEqual(outer, { base: '[{ title: "T", gallery: [{ src: a }, { src: b }] }]', path: [0, 'gallery', 1, 'src'], held: undefined });
  assert.ok(outer !== undefined);
  assert.equal(literalWithCode(outer.base, outer.path, 'c'), '[{ title: "T", gallery: [{ src: a }, { src: c }] }]');
  // A new item: the list with the item at its end, the item's object put in its place.
  const item = outerTarget({ base: '[{ image: a }, { alt: "" }]', path: [1] }, { base: '{ alt: "New" }', path: ['image'], held: undefined });
  assert.ok(item !== undefined);
  assert.equal(literalWithCode(item.base, item.path, 'hero'), '[{ image: a }, { alt: "New", image: hero }]');
});

test('the type says the field is an image, and whether the import or its URL is written', () => {
  const component = [
    '---',
    'import type { ImageMetadata } from "astro";',
    'interface Props {',
    '  slides?: { image: ImageMetadata; alt: string }[];',
    '  scene?: { backdrop: ImageMetadata; poster: string };',
    '}',
    '---',
    '<div />',
  ].join('\n');
  const fields = schemaFieldsOf(readPropModel(component));
  const slides = fields.find((field) => field.name === 'slides');
  const scene = fields.find((field) => field.name === 'scene');
  assert.ok(slides?.shape !== undefined && scene?.shape !== undefined, 'both props carry their members');
  // The member keeps its type (`other`) and says it is an image, so a name that implies nothing (`backdrop`) is one too.
  assert.deepEqual(
    slides.shape.map((member) => [member.name, member.type, member.format]),
    [
      ['image', 'other', 'image'],
      ['alt', 'string', undefined],
    ],
  );
  assert.deepEqual(
    itemShapeOf(scene.shape)?.map((field) => [field.name, field.kind]),
    [
      ['backdrop', 'image'],
      ['poster', 'image'],
    ],
  );
  // ImageMetadata takes the import itself; a string takes its URL, whatever the field held.
  assert.equal(itemAssetReference(slides.shape, [1, 'image'], 'url'), 'module');
  assert.equal(itemAssetReference(scene.shape, ['poster'], 'module'), 'url');
  // A list the type says nothing about keeps what the field holds; an empty field takes the URL.
  assert.equal(itemAssetReference(undefined, [0, 'image'], 'module'), 'module');
  assert.equal(itemAssetReference(undefined, [0, 'image'], undefined), 'url');
  assert.equal(itemAssetReference(slides.shape, [0, 'caption'], undefined), 'url');
});

test('what a field holds is read from its code', () => {
  assert.equal(heldReference({ text: 'hero1', quote: undefined }), 'module');
  assert.equal(heldReference({ text: 'hero1.src', quote: undefined }), 'url');
  assert.equal(heldReference({ text: '/images/a.jpg', quote: '"' }), 'url');
  assert.equal(heldReference({ text: '', quote: '"' }), undefined);
  assert.equal(heldReference({ text: 'bild("hero")', quote: undefined }), undefined);
});

test('the host can tell whether the prop changed while it looked the import up', () => {
  const model = modelOf(odaPage());
  const before = propSnapshot(model, heroOf(model).id, 'slides');
  assert.equal(before, propSnapshot(modelOf(odaPage()), heroOf(model).id, 'slides'), 'the same value reads the same');
  const edited = pick(model, 'src/assets/images/hero-3.jpg', '../../assets/images/hero-3.jpg');
  assert.notEqual(propSnapshot(edited, heroOf(edited).id, 'slides'), before, 'an edit in between is seen');
  assert.equal(propSnapshot(model, heroOf(model).id, 'scene'), undefined, 'a prop not set');
  assert.equal(propSnapshot(model, 'gone', 'slides'), undefined, 'a node that is gone');
});
