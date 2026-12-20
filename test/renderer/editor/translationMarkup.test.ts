// Goal: a translation whose entry holds simple inline markup (a `<br>`, a non-breaking space, a styled span) is typed
// as the words a visitor reads, and what is typed is written back with every tag and every untouched byte left where
// it was. Markup that is not inline (a block, a script, a comment) is never typed over: it is named, with its words.
// Method: the pure module (src/editor/translationMarkup.ts) through the renderer's bundler, over entries modelled on
// a real site's dictionary. Each case states the entry, the words shown, the words typed, and the exact entry that
// results, byte for byte; the texts the canvas edits one by one are checked the same way.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type * as MarkupModule from '../../../src/editor/translationMarkup.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isMarkup = (value: unknown): value is typeof MarkupModule => isRecord(value) && typeof value['readTranslationMarkup'] === 'function';

assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
const loaded = loadRenderer('src/editor/translationMarkup.ts');
assert.ok(isMarkup(loaded), 'the module exports what this test calls');
const { readTranslationMarkup, translationMarkupPlain, translationMarkupWithPlain, translationMarkupRuns, translationMarkupWithRun, translationMarkupOfWords } =
  loaded;

function markupOf(entry: string): MarkupModule.TranslationMarkup {
  const reading = readTranslationMarkup(entry);
  assert.equal(reading.kind, 'markup', entry);
  assert.ok(reading.kind === 'markup');
  return reading.markup;
}

const typedOver = (entry: string, next: string): string => translationMarkupWithPlain(markupOf(entry), next);

const HEADLINE = 'Entdecken Sie Luzern – <span class="text-style-muted">so dass jeder Schritt neue Eindrücke eröffnet...</span> vom Seeufer bis zu den Bergen';

test('an entry without a tag or an entity is plain words; one with either is markup, read as the words a visitor sees', () => {
  for (const entry of ['', 'Klare Linien', 'Preis < 100 & mehr', 'a <3 b', 'Tom & Jerry; AT&T', '5 > 3']) {
    assert.equal(readTranslationMarkup(entry).kind, 'plain', entry);
  }
  assert.equal(
    translationMarkupPlain(markupOf(HEADLINE)),
    'Entdecken Sie Luzern – so dass jeder Schritt neue Eindrücke eröffnet... vom Seeufer bis zu den Bergen',
  );
  assert.equal(translationMarkupPlain(markupOf('Zeile eins<br>Zeile zwei<br />drei')), 'Zeile eins\nZeile zwei\ndrei');
  assert.equal(translationMarkupPlain(markupOf('Wein&nbsp;&amp;&nbsp;Kerze &ndash; ab 18&#8239;Uhr &#x263A;')), 'Wein\u00A0&\u00A0Kerze – ab 18\u202FUhr ☺');
  // An entity this module does not know stays the characters it is written with.
  assert.equal(translationMarkupPlain(markupOf('a &unknown; b &amp; c')), 'a &unknown; b & c');
});

test('an entity this module cannot name makes the entry markup all the same, and is never escaped a second time', () => {
  for (const entry of ['Espa&ntilde;ol &zzz; hier', 'Pfeil &xrarr; weiter', 'x &#1114112; y']) {
    assert.equal(readTranslationMarkup(entry).kind, 'markup', entry);
  }
  assert.equal(translationMarkupPlain(markupOf('Espa&ntilde;a')), 'España');
  assert.equal(typedOver('Espa&ntilde;a ist sch&ouml;n', 'España ist sehr schön'), 'Espa&ntilde;a ist sehr sch&ouml;n');
  // The characters of an unknown entity are shown as written and kept as written.
  assert.equal(translationMarkupPlain(markupOf('Pfeil &xrarr; weiter')), 'Pfeil &xrarr; weiter');
  assert.equal(typedOver('Pfeil &xrarr; weiter', 'Pfeil &xrarr; weiter & mehr'), 'Pfeil &xrarr; weiter &amp; mehr');
  // Plain words printed as HTML: only what was typed over is rewritten.
  const plain = readTranslationMarkup('a < b und c');
  assert.ok(plain.kind === 'plain');
  assert.equal(translationMarkupWithPlain(plain.markup, 'a < b und d & e'), 'a < b und d &amp; e');
});

test('typing inside one text rewrites only that text; tags and untouched bytes stay as written', () => {
  assert.equal(
    typedOver(HEADLINE, 'Entdecken Sie Luzern – so dass jeder Schritt neue Eindrücke eröffnet... vom Seeufer bis zu den Gipfeln'),
    HEADLINE.replace('Bergen', 'Gipfeln'),
  );
  assert.equal(
    typedOver(HEADLINE, 'Entdecken Sie Luzern – so dass jeder Weg neue Eindrücke eröffnet... vom Seeufer bis zu den Bergen'),
    HEADLINE.replace('Schritt', 'Weg'),
    'words inside the span stay inside it',
  );
  assert.equal(typedOver(HEADLINE, translationMarkupPlain(markupOf(HEADLINE))), HEADLINE, 'the same words write the same entry');
  // Entities that were not touched keep their spelling; typed markup characters become entities.
  assert.equal(typedOver('Wein&nbsp;&amp;&nbsp;Kerze', 'Wein\u00A0&\u00A0Kerzen'), 'Wein&nbsp;&amp;&nbsp;Kerzen');
  assert.equal(typedOver('A&nbsp;B x <b>c</b>', 'A\u00A0B & <d> x c'), 'A&nbsp;B &amp; &lt;d&gt; x <b>c</b>');
  assert.equal(typedOver('A<br>B', 'A\nB\u00A0C'), 'A<br>B&nbsp;C');
});

test('a whole text typed over stays in its tag; a change across tags keeps every tag', () => {
  // The span's words selected and replaced: the new words are the span's.
  assert.equal(
    typedOver('Luzern <span class="m">Schritt für Schritt</span> erleben', 'Luzern ganz neu erleben'),
    'Luzern <span class="m">ganz neu</span> erleben',
  );
  // A change that starts before the span and ends after it: the typed words stand where the change began.
  assert.equal(typedOver('AAA <em>BBB</em> CCC', 'AX. CCC'), 'AX.<em></em> CCC');
  // Everything replaced: the words go to the first text, the tags stay.
  assert.equal(typedOver('Alt <em>betont</em> Ende', 'Ganz neu'), 'Ganz neu<em></em>');
  // Everything deleted.
  assert.equal(typedOver('Alt <em>betont</em>', ''), '<em></em>');
});

test('several edits made before the words are written are each laid over the text they were made in', () => {
  const entry = 'Discover Lucerne – <span class="m">step by step</span> from the lake';
  assert.equal(
    typedOver(entry, 'Discover Lucerne – stride by stride from the lake & beyond'),
    'Discover Lucerne – <span class="m">stride by stride</span> from the lake &amp; beyond',
  );
  // The styled words typed over as a whole stay styled, whatever of them comes back in what was typed.
  assert.equal(
    typedOver(entry, 'Discover Lucerne – one step at a time from the lake'),
    'Discover Lucerne – <span class="m">one step at a time</span> from the lake',
  );
  assert.equal(typedOver(entry, 'Explore Lucerne – step by step from the shore'), 'Explore Lucerne – <span class="m">step by step</span> from the shore');
  // A word lengthened where two texts meet stays the word it was.
  assert.equal(typedOver('im <span>Berg</span>land', 'im Gebergland'), 'im <span>Geberg</span>land');
  assert.equal(typedOver('ein <span>Schritt</span> weiter', 'ein Schritte weiter'), 'ein <span>Schritte</span> weiter');
  assert.equal(typedOver('im <span>berg</span>land', 'im gebergland'), 'im <span>geberg</span>land');
  // A word added before a styled one, with a space after it, is styled with it; one added after it is the next text's.
  assert.equal(typedOver('ein <span>Schritt</span> weiter', 'ein großer Schritt weiter'), 'ein <span>großer Schritt</span> weiter');
  assert.equal(typedOver('ein <span>Schritt</span> weiter', 'ein Schritt mehr weiter'), 'ein <span>Schritt</span> mehr weiter');
});

test('words typed where two texts meet join the one before; after a tag or a break, the one after', () => {
  assert.equal(typedOver('AAA<span>BBB</span>', 'AAAXBBB'), 'AAAX<span>BBB</span>');
  assert.equal(typedOver('<span>BBB</span> CCC', 'XBBB CCC'), '<span>XBBB</span> CCC');
  assert.equal(typedOver('<span>BBB</span>', 'BBBX'), '<span>BBBX</span>');
  assert.equal(typedOver('eins<br>zwei', 'eins\nXzwei'), 'eins<br>Xzwei');
  assert.equal(typedOver('eins<br>zwei', 'einsX\nzwei'), 'einsX<br>zwei');
  // Where no text stands (after a last break, in an entry of tags only) the words are a text of their own.
  assert.equal(typedOver('eins<br>', 'eins\nzwei'), 'eins<br>zwei');
  assert.equal(typedOver('<span class="m"></span><br>', 'neu\n'), 'neu<span class="m"></span><br>');
});

test('a line break typed is a `<br>` as the entry writes them, and one typed over goes with its line break alone', () => {
  assert.equal(typedOver('eins<br />zwei', 'eins\nzwei\ndrei'), 'eins<br />zwei<br />drei');
  assert.equal(typedOver('eins&nbsp;zwei', 'eins\u00A0zwei\ndrei'), 'eins&nbsp;zwei<br>drei');
  assert.equal(typedOver('eins<br>zwei<br>drei', 'eins zwei\ndrei'), 'eins zwei<br>drei');
  assert.equal(typedOver('eins<br><b>zwei</b>', 'einszwei'), 'eins<b>zwei</b>');
  // Windows line endings are one line break.
  assert.equal(typedOver('eins<br>zwei', 'eins\r\nzwei\r\ndrei'), 'eins<br>zwei<br>drei');
});

test('characters outside the basic plane and combining marks are whole characters of the words', () => {
  assert.equal(typedOver('Hallo 👋 <b>Welt</b>', 'Hallo 🌍 Welt'), 'Hallo 🌍 <b>Welt</b>');
  assert.equal(typedOver('a&#x1F600;b<br>c', 'a😀bd\nc'), 'a&#x1F600;bd<br>c');
});

test('the texts the canvas edits one by one are the entry\u2019s text nodes, and each is written alone', () => {
  const markup = markupOf(HEADLINE);
  assert.deepEqual(translationMarkupRuns(markup), [
    'Entdecken Sie Luzern – ',
    'so dass jeder Schritt neue Eindrücke eröffnet...',
    ' vom Seeufer bis zu den Bergen',
  ]);
  assert.equal(
    translationMarkupWithRun(markup, 1, 'Schritt für Schritt & mehr'),
    HEADLINE.replace('so dass jeder Schritt neue Eindrücke eröffnet...', 'Schritt für Schritt &amp; mehr'),
  );
  assert.equal(translationMarkupWithRun(markup, 0, 'Luzern – '), HEADLINE.replace('Entdecken Sie Luzern – ', 'Luzern – '));
  assert.equal(translationMarkupWithRun(markup, 3, 'x'), undefined, 'a text the entry does not hold');
  // A break parts two texts as a tag does; an entity does not.
  assert.deepEqual(translationMarkupRuns(markupOf('eins&nbsp;zwei<br>drei')), ['eins\u00A0zwei', 'drei']);
  assert.equal(translationMarkupWithRun(markupOf('eins&nbsp;zwei<br>drei'), 1, 'vier'), 'eins&nbsp;zwei<br>vier');
});

test('markup that is not inline is never typed over: it is named, with the words it shows', () => {
  for (const [entry, tag] of [
    ['<p>Absatz</p>', '<p>'],
    ['Text <div class="x">Block</div>', '<div>'],
    ['<ul><li>eins</li></ul>', '<ul>'],
    ['Hallo <script>alert(1)</script>', '<script>'],
    ['Bild <img src="/a.jpg" alt="A"> hier', '<img>'],
    ['vor <!-- Notiz --> nach', '<!-- -->'],
    ['<h2>Titel</h2><br>mehr', '<h2>'],
  ] as const) {
    const reading = readTranslationMarkup(entry);
    assert.equal(reading.kind, 'unsafe', entry);
    assert.ok(reading.kind === 'unsafe');
    assert.equal(reading.tag, tag, entry);
  }
  const reading = readTranslationMarkup('<p>Erster <b>Absatz</b></p>');
  assert.ok(reading.kind === 'unsafe');
  assert.equal(reading.words, 'Erster Absatz');
  // Inline tags with any attributes are read, whatever their case.
  assert.equal(readTranslationMarkup('<A HREF="/x?a=1&b=2" title=\'a > b\'>Link</A> <SPAN data-x>y</SPAN><wbr>').kind, 'markup');
});

test('words for an entry printed as HTML that has no markup yet: nothing typed becomes a tag or an entity', () => {
  assert.equal(translationMarkupOfWords('Tom & Jerry <3'), 'Tom &amp; Jerry &lt;3');
  assert.equal(translationMarkupOfWords('eins\nzwei'), 'eins<br>zwei');
  assert.equal(translationMarkupOfWords('Klare Linien'), 'Klare Linien');
});

test('any words typed over any entry read back as those words, and never change a tag', () => {
  // A fixed seed: the same entries and edits on every run.
  let seed = 20261220;
  const next = (bound: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % bound;
  };
  const pieces = ['Luzern', ' ', 'am See', '&nbsp;', '<br>', '<span class="m">', '</span>', '<em>', '</em>', '&amp;', 'ä', '😀', '<br />', '–'];
  const typedPieces = ['neu', ' ', '\n', '&', '<', '>', '\u00A0', 'ß', '🙂', ''];
  for (let round = 0; round < 400; round++) {
    const entry = Array.from({ length: 1 + next(8) }, () => pieces[next(pieces.length)] ?? '').join('');
    const reading = readTranslationMarkup(entry);
    if (reading.kind !== 'markup') {
      continue;
    }
    const plain = Array.from(translationMarkupPlain(reading.markup));
    const from = next(plain.length + 1);
    const to = from + next(plain.length - from + 1);
    const typed = Array.from({ length: next(4) }, () => typedPieces[next(typedPieces.length)] ?? '').join('');
    const wanted = [...plain.slice(0, from), ...Array.from(typed), ...plain.slice(to)].join('');
    const result = translationMarkupWithPlain(reading.markup, wanted);
    const again = readTranslationMarkup(result);
    const shown = again.kind === 'markup' ? translationMarkupPlain(again.markup) : again.kind === 'plain' ? result : undefined;
    assert.equal(shown, wanted, `${JSON.stringify(entry)} typed to ${JSON.stringify(wanted)} gave ${JSON.stringify(result)}`);
    const tags = (text: string): string[] => text.match(/<\/?(?:span|em)[^>]*>/g) ?? [];
    assert.deepEqual(tags(result), tags(entry), `the tags of ${JSON.stringify(entry)} stay in ${JSON.stringify(result)}`);
  }
});
