// Goal: an upload with sizes writes each image at the chosen widths as `<name>-<width>.<ext>` in the chosen format,
// never enlarges, never writes over a file that exists, copies other files unchanged, and keeps the original only when
// asked; replacing a whole stack rewrites every file at its own width and format under its own name, and changes
// nothing when one file of the stack cannot be rewritten.
// Method: real sharp encodes in a throwaway project; each output is decoded to check its width and format, and the
// files that must not change are compared byte for byte.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const sharp = require('sharp');
const { importImageVariants, replaceImageStack } = require('#dist/electron/project/imageVariants.js');

const picture = (width, height, colour) =>
  sharp({ create: { width, height, channels: 3, background: colour } })
    .jpeg()
    .toBuffer();
const decoded = async (file) => sharp(fs.readFileSync(file)).metadata();

function project() {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-variants-'));
  fs.mkdirSync(path.join(projectPath, 'public/img'), { recursive: true });
  const sources = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-variant-sources-'));
  return {
    projectPath,
    sources,
    cleanup: () => {
      fs.rmSync(projectPath, { recursive: true, force: true });
      fs.rmSync(sources, { recursive: true, force: true });
    },
  };
}

test('an upload writes every width that fits, in the chosen format, and copies other files unchanged', async () => {
  const { projectPath, sources, cleanup } = project();
  try {
    fs.writeFileSync(path.join(sources, 'Hero.jpg'), await picture(1000, 500, { r: 200, g: 40, b: 40 }));
    fs.writeFileSync(path.join(sources, 'notes.txt'), 'hello');
    fs.writeFileSync(path.join(sources, 'broken.png'), 'not a png');
    let writes = 0;
    const result = await importImageVariants({
      projectPath,
      targetRel: 'public/img',
      filePaths: [path.join(sources, 'Hero.jpg'), path.join(sources, 'notes.txt'), path.join(sources, 'broken.png')],
      options: { widthsPx: [400, 800, 1600], format: 'webp', quality: 75, keepOriginal: false },
      noteAppWrite: () => {
        writes += 1;
      },
    });
    assert.deepEqual(result, { added: 3, existing: 0, failed: ['broken.png'] });
    assert.ok(writes >= 3, 'every write is the app’s own');
    const directory = path.join(projectPath, 'public/img');
    assert.deepEqual(fs.readdirSync(directory).sort(), ['Hero-400.webp', 'Hero-800.webp', 'notes.txt'], 'no 1600: the picture is 1000 wide');
    for (const [name, width] of [
      ['Hero-400.webp', 400],
      ['Hero-800.webp', 800],
    ]) {
      const metadata = await decoded(path.join(directory, name));
      assert.equal(metadata.format, 'webp');
      assert.equal(metadata.width, width);
      assert.equal(metadata.height, width / 2, 'the aspect ratio is kept');
    }
    assert.equal(fs.readFileSync(path.join(directory, 'notes.txt'), 'utf8'), 'hello');
  } finally {
    cleanup();
  }
});

test('an upload keeps the original when asked and leaves existing names alone', async () => {
  const { projectPath, sources, cleanup } = project();
  try {
    const source = path.join(sources, 'photo.jpg');
    fs.writeFileSync(source, await picture(600, 300, { r: 0, g: 0, b: 255 }));
    const directory = path.join(projectPath, 'public/img');
    fs.writeFileSync(path.join(directory, 'photo-400.avif'), 'keep me');
    const result = await importImageVariants({
      projectPath,
      targetRel: 'public/img',
      filePaths: [source],
      options: { widthsPx: [400, 2400], format: 'avif', quality: 62, keepOriginal: true },
      noteAppWrite: () => {},
    });
    assert.deepEqual(result, { added: 1, existing: 1, failed: [] }, '2400 is too wide, 400 exists, the original is new');
    assert.equal(fs.readFileSync(path.join(directory, 'photo-400.avif'), 'utf8'), 'keep me');
    assert.ok(fs.readFileSync(path.join(directory, 'photo.jpg')).equals(fs.readFileSync(source)), 'the original is copied byte for byte');
  } finally {
    cleanup();
  }
});

test('replacing a stack rewrites every file at its own width and format under its own name', async () => {
  const { projectPath, sources, cleanup } = project();
  try {
    const directory = path.join(projectPath, 'public/img');
    fs.writeFileSync(
      path.join(directory, 'hero-400.avif'),
      await sharp(await picture(400, 200, { r: 1, g: 1, b: 1 }))
        .avif()
        .toBuffer(),
    );
    fs.writeFileSync(
      path.join(directory, 'hero-800.webp'),
      await sharp(await picture(800, 400, { r: 1, g: 1, b: 1 }))
        .webp()
        .toBuffer(),
    );
    fs.writeFileSync(
      path.join(directory, 'hero.png'),
      await sharp(await picture(1200, 600, { r: 1, g: 1, b: 1 }))
        .png()
        .toBuffer(),
    );
    const replacement = path.join(sources, 'new.jpg');
    fs.writeFileSync(replacement, await picture(1000, 1000, { r: 250, g: 250, b: 0 }));
    const result = await replaceImageStack({
      projectPath,
      rels: ['public/img/hero.png', 'public/img/hero-800.webp', 'public/img/hero-400.avif'],
      sourcePath: replacement,
      noteAppWrite: () => {},
    });
    assert.deepEqual(result, { ok: true, value: 3 });
    assert.deepEqual(fs.readdirSync(directory).sort(), ['hero-400.avif', 'hero-800.webp', 'hero.png'], 'same names, no temporary files left');
    const expected = [
      ['hero-400.avif', 400, 'heif'],
      ['hero-800.webp', 800, 'webp'],
      ['hero.png', 1200, 'png'],
    ];
    for (const [name, width, format] of expected) {
      const metadata = await decoded(path.join(directory, name));
      assert.equal(metadata.width, width, `${name} keeps its width (the new square picture is enlarged to 1200 for hero.png)`);
      assert.equal(metadata.height, width, `${name} takes the new picture's shape`);
      assert.equal(metadata.format, format);
    }
  } finally {
    cleanup();
  }
});

test('a stack holding a file the encoder cannot write changes nothing', async () => {
  const { projectPath, sources, cleanup } = project();
  try {
    const directory = path.join(projectPath, 'public/img');
    const before = await sharp(await picture(400, 200, { r: 1, g: 1, b: 1 }))
      .webp()
      .toBuffer();
    fs.writeFileSync(path.join(directory, 'logo-400.webp'), before);
    fs.writeFileSync(path.join(directory, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    const replacement = path.join(sources, 'new.jpg');
    fs.writeFileSync(replacement, await picture(500, 500, { r: 9, g: 9, b: 9 }));
    const result = await replaceImageStack({
      projectPath,
      rels: ['public/img/logo-400.webp', 'public/img/logo.svg'],
      sourcePath: replacement,
      noteAppWrite: () => {},
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /logo\.svg/);
    assert.ok(fs.readFileSync(path.join(directory, 'logo-400.webp')).equals(before), 'the first file was not written either');
  } finally {
    cleanup();
  }
});

test('a stack whose files do not share one aspect ratio is refused, and nothing changes', async () => {
  const { projectPath, sources, cleanup } = project();
  try {
    const directory = path.join(projectPath, 'public/img');
    const landscape = await picture(800, 600, { r: 1, g: 1, b: 1 });
    const portrait = await picture(600, 800, { r: 2, g: 2, b: 2 });
    fs.writeFileSync(path.join(directory, 'IMG_1240.jpg'), landscape);
    fs.writeFileSync(path.join(directory, 'IMG_1280.jpg'), portrait);
    const replacement = path.join(sources, 'new.jpg');
    fs.writeFileSync(replacement, await picture(500, 500, { r: 9, g: 9, b: 9 }));
    const result = await replaceImageStack({
      projectPath,
      rels: ['public/img/IMG_1240.jpg', 'public/img/IMG_1280.jpg'],
      sourcePath: replacement,
      noteAppWrite: () => {},
    });
    assert.equal(result.ok, false);
    assert.ok(fs.readFileSync(path.join(directory, 'IMG_1240.jpg')).equals(landscape));
    assert.ok(fs.readFileSync(path.join(directory, 'IMG_1280.jpg')).equals(portrait));
  } finally {
    cleanup();
  }
});

test(
  'a source that cannot be written fails alone; the rest of the upload goes on',
  { skip: process.platform === 'win32' || process.getuid?.() === 0 },
  async () => {
    const { projectPath, sources, cleanup } = project();
    const locked = path.join(projectPath, 'public/img/locked');
    try {
      fs.mkdirSync(locked);
      fs.writeFileSync(path.join(sources, 'a.jpg'), await picture(900, 450, { r: 5, g: 5, b: 5 }));
      fs.chmodSync(locked, 0o555);
      const result = await importImageVariants({
        projectPath,
        targetRel: 'public/img/locked',
        filePaths: [path.join(sources, 'a.jpg'), path.join(sources, 'a.jpg')],
        options: { widthsPx: [400, 800], format: 'webp', quality: 75, keepOriginal: false },
        noteAppWrite: () => {},
      });
      assert.deepEqual(result, { added: 0, existing: 0, failed: ['a.jpg', 'a.jpg'] }, 'no throw: each source is reported');
      assert.deepEqual(fs.readdirSync(locked), []);
    } finally {
      fs.chmodSync(locked, 0o755);
      cleanup();
    }
  },
);

test('the panel reads an AVIF file’s pixel size from its header', async () => {
  const { imageSizeOf } = require('#dist/electron/project/assetFiles.js');
  const { projectPath, cleanup } = project();
  try {
    const file = path.join(projectPath, 'public/img/hero-640.avif');
    fs.writeFileSync(
      file,
      await sharp(await picture(640, 360, { r: 3, g: 3, b: 3 }))
        .avif()
        .toBuffer(),
    );
    assert.deepEqual(imageSizeOf(file), { w: 640, h: 360 });
  } finally {
    cleanup();
  }
});
