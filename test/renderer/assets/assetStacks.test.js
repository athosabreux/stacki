// Goal: size variants of one image (hero.jpg, hero-400.avif, hero-800w.webp, logo@2x.png) read as one stack, the
// stack's stand-in is the original or else the widest file, an open stack draws its files right after its head, and
// an upload with sizes names its files `<name>-<width>.<ext>`, never enlarging, so they stack. The dialog's choices are
// parsed at the IPC boundary and remembered per project.
// Methodology: run the real pure modules (shared/properties/imageVariants.ts, src/features/assets/assetStacks.ts,
// shared/ipc/assetVariants.ts, src/features/assets/assetUploadPreferences.ts) through the app's bundler and hold them
// to hand-made names and lists: every suffix form, names that only look like variants (too small or too large a number,
// no extension, not an image), case, folders, sort order and search, and every bad option shape the boundary refuses.
const test = require('node:test');
const assert = require('node:assert/strict');
const loadRenderer = require('../../helpers/rendererModule');
const variants = loadRenderer('shared/properties/imageVariants.ts');
const stacks = loadRenderer('src/features/assets/assetStacks.ts');
const contract = loadRenderer('shared/ipc/assetVariants.ts');
const uploadPreferences = loadRenderer('src/features/assets/assetUploadPreferences.ts');

const file = (rel, size = 10) => {
  const slash = rel.lastIndexOf('/');
  return { rel, name: rel.slice(slash + 1), parent: rel.slice(0, slash), size, isDir: false };
};
const rels = (files) => files.map((entry) => entry.rel);

test('every suffix form reads as a size, anything else is an original or no image', () => {
  assert.deepEqual(variants.parseVariantName('hero-800.avif'), { base: 'hero', extension: 'avif', size: { kind: 'width', widthPx: 800, explicit: false } });
  assert.deepEqual(variants.parseVariantName('hero_1600.JPG'), { base: 'hero', extension: 'JPG', size: { kind: 'width', widthPx: 1600, explicit: false } });
  assert.deepEqual(variants.parseVariantName('hero-800w.webp'), { base: 'hero', extension: 'webp', size: { kind: 'width', widthPx: 800, explicit: true } });
  assert.deepEqual(variants.parseVariantName('logo@2x.png'), { base: 'logo', extension: 'png', size: { kind: 'density', factor: 2 } });
  assert.deepEqual(variants.parseVariantName('logo@1.5x.png'), { base: 'logo', extension: 'png', size: { kind: 'density', factor: 1.5 } });
  assert.deepEqual(variants.parseVariantName('hero.jpg'), { base: 'hero', extension: 'jpg', size: { kind: 'original' } });
  assert.deepEqual(variants.parseVariantName('my-hero-image-1200.avif').base, 'my-hero-image');
  // Numbers outside a plausible width are part of the name.
  assert.deepEqual(variants.parseVariantName('icon-2.png').size, { kind: 'original' });
  assert.deepEqual(variants.parseVariantName('id-123456.png').size, { kind: 'original' });
  assert.deepEqual(variants.parseVariantName('photo-20000.jpg').size, { kind: 'original' });
  assert.deepEqual(variants.parseVariantName('logo@0x.png').size, { kind: 'original' });
  assert.equal(variants.parseVariantName('800.jpg').base, '800', 'a bare number has no base to strip it from');
  for (const name of ['readme.md', 'font-400.woff2', 'clip-800.mp4', 'noextension', '.hidden', 'trailing.']) {
    assert.equal(variants.parseVariantName(name), undefined, name);
  }
});

test('size labels name widths and densities, and leave the original to the caller', () => {
  assert.equal(variants.variantSizeLabel({ kind: 'width', widthPx: 800 }), '800w');
  assert.equal(variants.variantSizeLabel({ kind: 'density', factor: 2 }), '@2x');
  assert.equal(variants.variantSizeLabel({ kind: 'original' }), undefined);
});

test('files of one folder and base stack; the original stands for the stack, else the widest', () => {
  const files = [
    file('public/img/hero-400.avif', 30),
    file('public/img/hero-1600.avif', 300),
    file('public/img/Hero.jpg', 900),
    file('public/img/hero-800.avif', 100),
    file('public/img/logo.svg'),
    file('public/other/hero-400.avif'),
  ];
  const built = stacks.buildAssetStacks(files);
  assert.equal(built.byHead.size, 1, 'one stack; the lone hero in another folder and the logo stay files');
  const stack = built.byHead.get('public/img/Hero.jpg');
  assert.ok(stack, 'the original stands for the stack, whatever its case');
  assert.deepEqual(rels(stack.members), ['public/img/Hero.jpg', 'public/img/hero-1600.avif', 'public/img/hero-800.avif', 'public/img/hero-400.avif']);
  assert.equal(built.byMember.get('public/img/hero-400.avif'), stack);
  assert.equal(built.byMember.has('public/other/hero-400.avif'), false);

  const noOriginal = stacks.buildAssetStacks([file('public/a-400.webp'), file('public/a-2400.webp'), file('public/a@2x.webp')]);
  assert.deepEqual(rels([...noOriginal.byHead.values()][0].members), ['public/a-2400.webp', 'public/a-400.webp', 'public/a@2x.webp'], 'the widest leads');

  const formats = stacks.buildAssetStacks([file('public/b.avif', 40), file('public/b.jpg', 400)]);
  assert.equal([...formats.byHead.keys()][0], 'public/b.jpg', 'two originals: the larger file leads');
});

test('the drawn list keeps the sort, shows a closed stack as its head and an open one in place', () => {
  const files = [file('public/z.png'), file('public/hero-400.avif'), file('public/a.png'), file('public/hero.jpg'), file('public/hero-800.avif')];
  const built = stacks.buildAssetStacks(files);
  assert.deepEqual(rels(stacks.stackedFiles(files, built, new Set())), ['public/z.png', 'public/a.png', 'public/hero.jpg'], 'the head sits where it sorted');
  const key = [...built.byHead.values()][0].key;
  assert.deepEqual(rels(stacks.stackedFiles(files, built, new Set([key]))), [
    'public/z.png',
    'public/a.png',
    'public/hero.jpg',
    'public/hero-800.avif',
    'public/hero-400.avif',
  ]);
  assert.equal(stacks.stackedFiles(files, stacks.NO_STACKS, new Set()), files, 'with stacks off the list is untouched');
  const head = stacks.stackRole(file('public/hero.jpg'), built, new Set([key]));
  assert.equal(head.kind, 'head');
  assert.equal(head.open, true);
  assert.equal(stacks.stackRole(file('public/hero-400.avif'), built, new Set()).kind, 'member');
  assert.equal(stacks.stackRole(file('public/a.png'), built, new Set()).kind, 'none');
});

test('a search that finds one variant shows it alone; one that finds several shows their stack', () => {
  const one = [file('public/hero-800.avif')];
  assert.deepEqual(rels(stacks.stackedFiles(one, stacks.buildAssetStacks(one), new Set())), ['public/hero-800.avif']);
  const two = [file('public/hero-800.avif'), file('public/hero-400.avif')];
  assert.deepEqual(rels(stacks.stackedFiles(two, stacks.buildAssetStacks(two), new Set())), ['public/hero-800.avif']);
});

test('an upload names each width <name>-<width>.<ext>, smallest first, never wider than the image', () => {
  const plan = variants.planVariantOutputs({
    sourceName: 'Hero.JPG',
    sourceWidthPx: 1500,
    widthsPx: [1600, 400, 800, 800],
    format: 'avif',
    keepOriginal: false,
  });
  assert.deepEqual(plan, {
    outputs: [
      { name: 'Hero-400.avif', widthPx: 400, encoding: 'avif' },
      { name: 'Hero-800.avif', widthPx: 800, encoding: 'avif' },
    ],
    original: undefined,
  });
  const tooWide = variants.planVariantOutputs({ sourceName: 'tiny.png', sourceWidthPx: 300, widthsPx: [800, 1600], format: 'webp', keepOriginal: true });
  assert.deepEqual(tooWide.outputs, [{ name: 'tiny-300.webp', widthPx: 300, encoding: 'webp' }], 'never nothing: once at its own width');
  assert.equal(tooWide.original, 'tiny.png');
  const renamed = variants.planVariantOutputs({
    sourceName: 'hero-1600.jpg',
    sourceWidthPx: 1600,
    widthsPx: [800, 1600],
    format: 'original',
    keepOriginal: true,
  });
  assert.deepEqual(
    renamed.outputs.map((output) => output.name),
    ['hero-800.jpg', 'hero-1600.jpg'],
  );
  assert.equal(renamed.original, undefined, 'an original whose name a size already takes is not written twice');
  const formats = (sourceName, format) =>
    variants.planVariantOutputs({ sourceName, sourceWidthPx: 1000, widthsPx: [500], format, keepOriginal: false }).outputs[0];
  assert.deepEqual(formats('a.jpeg', 'original'), { name: 'a-500.jpeg', widthPx: 500, encoding: 'jpeg' });
  assert.deepEqual(formats('a.png', 'original'), { name: 'a-500.png', widthPx: 500, encoding: 'png' });
  assert.deepEqual(formats('a.tif', 'original'), { name: 'a-500.jpg', widthPx: 500, encoding: 'jpeg' }, 'TIFF has no web use');
  assert.deepEqual(formats('a.png', 'jpeg'), { name: 'a-500.jpg', widthPx: 500, encoding: 'jpeg' });
  assert.throws(
    () => variants.planVariantOutputs({ sourceName: 'a.png', sourceWidthPx: 0, widthsPx: [500], format: 'avif', keepOriginal: false }),
    /A source image has a width/,
  );
  for (const output of plan.outputs) {
    assert.equal(variants.parseVariantName(output.name).size.kind, 'width', 'every name an upload writes reads back as a size');
  }
});

test('formats start at their own quality and only encodable extensions can be rewritten', () => {
  assert.equal(variants.defaultQuality('avif'), 62);
  assert.equal(variants.defaultQuality('webp'), 75);
  assert.equal(variants.defaultQuality('jpeg'), 80);
  assert.equal(variants.defaultQuality('original'), 80);
  assert.deepEqual(variants.encodingOfExtension('JPG'), { encoding: 'jpeg', extension: 'JPG' });
  for (const extension of ['svg', 'gif', 'tiff', 'mp4', '']) {
    assert.equal(variants.encodingOfExtension(extension), undefined, extension);
  }
});

test('a typed width is a whole number of plausible pixels', () => {
  assert.equal(variants.parseWidthText(' 1080 '), 1080);
  for (const text of ['', 'abc', '12', '1e3', '800.5', '-800', '99999', '16385']) {
    assert.equal(variants.parseWidthText(text), undefined, text);
  }
  assert.equal(variants.parseWidthText('16'), 16);
  assert.equal(variants.parseWidthText('16384'), 16384);
});

test('the upload options are parsed at the boundary: widths deduplicated and sorted, every bad shape refused', () => {
  const good = { widthsPx: [1600, 800, 800], format: 'webp', quality: 75, keepOriginal: true };
  assert.deepEqual(contract.parseVariantUploadOptions(good), { widthsPx: [800, 1600], format: 'webp', quality: 75, keepOriginal: true });
  const bad = [
    undefined,
    'avif',
    { ...good, widthsPx: [] },
    { ...good, widthsPx: [15] },
    { ...good, widthsPx: [16385] },
    { ...good, widthsPx: [800.5] },
    { ...good, widthsPx: '800' },
    { ...good, widthsPx: Array.from({ length: contract.VARIANT_WIDTHS_MAX + 1 }, (_, index) => 100 + index) },
    { ...good, format: 'gif' },
    { ...good, quality: 0 },
    { ...good, quality: 101 },
    { ...good, quality: 50.5 },
    { ...good, keepOriginal: 'yes' },
    { widthsPx: [800], format: 'avif', quality: 62 },
  ];
  for (const shape of bad) {
    assert.throws(() => contract.parseVariantUploadOptions(shape), undefined, JSON.stringify(shape));
  }
  assert.deepEqual(contract.parseVariantImportResult({ added: 2, existing: 1, failed: ['a.png'] }), { added: 2, existing: 1, failed: ['a.png'] });
  assert.throws(() => contract.parseVariantImportResult({ added: -1, existing: 0, failed: [] }));
  assert.deepEqual(contract.parseStackReplaceResult({ replaced: 3 }), { replaced: 3 });
});

test('the last upload choice is remembered per project, and anything malformed falls back to the default', () => {
  const values = new Map();
  const storage = { getItem: (key) => (values.has(key) ? values.get(key) : JSON.parse('null')), setItem: (key, value) => values.set(key, String(value)) };
  assert.deepEqual(uploadPreferences.loadAssetUploadChoice('/one', storage), uploadPreferences.ASSET_UPLOAD_DEFAULT);
  const choice = { widthsPx: [400, 1200], format: 'jpeg', quality: 70, keepOriginal: true };
  uploadPreferences.saveAssetUploadChoice('/one', choice, storage);
  assert.deepEqual(uploadPreferences.loadAssetUploadChoice('/one', storage), choice);
  assert.deepEqual(uploadPreferences.loadAssetUploadChoice('/two', storage), uploadPreferences.ASSET_UPLOAD_DEFAULT, 'another project keeps the default');
  values.set(uploadPreferences.ASSET_UPLOAD_KEY, JSON.stringify([['/one', { ...choice, quality: 500 }]]));
  assert.deepEqual(
    uploadPreferences.loadAssetUploadChoice('/one', storage),
    uploadPreferences.ASSET_UPLOAD_DEFAULT,
    'a stored choice main would refuse is dropped',
  );
  assert.deepEqual(
    uploadPreferences.ASSET_UPLOAD_DEFAULT,
    contract.parseVariantUploadOptions(uploadPreferences.ASSET_UPLOAD_DEFAULT),
    'the default is a valid choice',
  );
});

test('camera names and years never stack; widths and formats of one picture do', () => {
  const stackOf = (names) => [...stacks.buildAssetStacks(names.map((name) => file(`public/img/${name}`))).byHead.values()];
  assert.deepEqual(stackOf(['IMG_1234.jpg', 'IMG_1235.jpg']), [], 'consecutive camera numbers are photos, not widths');
  assert.deepEqual(stackOf(['IMG_1234.jpg', 'IMG_4711.jpg']), [], 'numbers that are no round width stay files');
  assert.deepEqual(stackOf(['DSC_0420.jpg', 'DSC_0421.jpg']), []);
  assert.deepEqual(stackOf(['team-2024.jpg', 'team-2025.jpg']), [], 'years are part of the name');
  assert.equal(variants.parseVariantName('team-2024.jpg').base, 'team-2024');
  assert.equal(variants.parseVariantName('team-2024w.jpg').size.kind, 'width', 'a written w is a width, even at 2024');
  const widths = stackOf(['hero-400.avif', 'hero-800.avif', 'hero-1600.avif']);
  assert.equal(widths.length, 1);
  assert.deepEqual(rels(widths[0].members), ['public/img/hero-1600.avif', 'public/img/hero-800.avif', 'public/img/hero-400.avif']);
  const formats = stackOf(['hero.jpg', 'hero.avif']);
  assert.equal(formats.length, 1, 'one original in two formats');
  assert.equal(stackOf(['shot_375.png', 'shot_1080.png']).length, 0, 'bare 375 is no round width: without an original, no stack');
  assert.equal(stackOf(['shot.png', 'shot_375.png']).length, 1, 'beside an original, any plausible width stacks');
  assert.equal(stackOf(['shot-375w.png', 'shot_1234.png']).length, 1, 'a written w vouches for the group');
  assert.equal(
    stacks.looksLikeWidths([{ size: { kind: 'width', widthPx: 768, explicit: false } }, { size: { kind: 'width', widthPx: 1080, explicit: false } }]),
    true,
  );
});

test('the whole stack of a file comes from the unfiltered folder listing', () => {
  const listing = [
    { ...file('public/img/hero.jpg'), isDir: false },
    { ...file('public/img/hero-800.avif'), isDir: false },
    { ...file('public/img/hero-400.avif'), isDir: false },
    { ...file('public/other/hero-1600.avif'), isDir: false },
    { rel: 'public/img/sub', name: 'sub', parent: 'public/img', isDir: true },
  ];
  const stack = stacks.folderStackOf(file('public/img/hero-800.avif'), listing);
  assert.deepEqual(
    rels(stack.members),
    ['public/img/hero.jpg', 'public/img/hero-800.avif', 'public/img/hero-400.avif'],
    'files a search hides belong to it too',
  );
  assert.equal(stacks.folderStackOf(file('public/other/hero-1600.avif'), listing), undefined, 'another folder is another stack');
});

test('sizes of one picture share one aspect ratio within rounding; anything else is not a stack to rewrite', () => {
  assert.equal(
    variants.sameAspectRatio([
      { widthPx: 1600, heightPx: 900 },
      { widthPx: 800, heightPx: 450 },
      { widthPx: 16, heightPx: 9 },
    ]),
    true,
  );
  assert.equal(
    variants.sameAspectRatio([
      { widthPx: 1600, heightPx: 901 },
      { widthPx: 401, heightPx: 225 },
    ]),
    true,
    'rounding to whole pixels',
  );
  assert.equal(
    variants.sameAspectRatio([
      { widthPx: 4032, heightPx: 3024 },
      { widthPx: 3024, heightPx: 4032 },
    ]),
    false,
    'portrait and landscape photos',
  );
  assert.equal(
    variants.sameAspectRatio([
      { widthPx: 1600, heightPx: 900 },
      { widthPx: 800, heightPx: 600 },
    ]),
    false,
  );
  assert.equal(variants.sameAspectRatio([]), false);
  assert.equal(variants.sameAspectRatio([{ widthPx: 0, heightPx: 10 }]), false);
});

test('an upload strips a bare number only when it is the picture’s own width', () => {
  const plan = (sourceName, sourceWidthPx) =>
    variants.planVariantOutputs({ sourceName, sourceWidthPx, widthsPx: [800], format: 'avif', keepOriginal: false }).outputs[0].name;
  assert.equal(plan('IMG_1234.jpg', 4032), 'IMG_1234-800.avif', 'two camera photos never share one name');
  assert.equal(plan('IMG_1235.jpg', 4032), 'IMG_1235-800.avif');
  assert.equal(plan('hero-1600.jpg', 1600), 'hero-800.avif');
  assert.equal(plan('hero-1600w.jpg', 2000), 'hero-800.avif', 'a written w is always a size suffix');
  assert.equal(plan('logo@2x.png', 2000), 'logo-800.avif');
  assert.equal(plan('team-2024.jpg', 3000), 'team-2024-800.avif');
});
