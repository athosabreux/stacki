// A translation that holds simple inline markup, edited as the words a visitor reads. A site prints some of its texts
// as HTML (`set:html={txt("hero.title")}`), and their dictionary entries then carry a line break, a non-breaking space
// or a styled span: `Discover Lucerne – <span class="text-style-muted">step by step</span><br>from the lake`. The
// person types words; the markup is the site's and stays exactly as it was written.
//
// The entry is read into its words and its tags. The words are shown as plain text (a `<br>` as a line break, an entity
// as the character it stands for), and what is typed is laid back over them: the part that changed is found by what
// stayed the same before and after it, and only that part of the entry's text is rewritten. Every tag, and every byte of
// the words that were not touched, stays where it was. Typed `<` and `&` are written as the entities they need, a
// typed line break as a `<br>`.
//
// Only inline markup is read this way. An entry with a block, a script, a comment or any tag not listed here is
// `unsafe`: its words are shown, read-only, and it is edited in its file. An entry without a tag or an entity is `plain`
// and needs none of this.

import { assert } from '../../shared/core/assert';

/** One character of the words: what a visitor reads, and how the entry writes it (`&nbsp;` for a non-breaking space). */
interface MarkupCharacter {
  readonly plain: string;
  readonly raw: string;
}

type MarkupToken =
  | { readonly kind: 'text'; readonly characters: readonly MarkupCharacter[] }
  /** A `<br>`: one line break in the words. */
  | { readonly kind: 'break'; readonly raw: string }
  /** An inline tag, opening or closing: no words of its own. */
  | { readonly kind: 'tag'; readonly raw: string };

/** An entry's words and tags, in the order they stand. No two text tokens are neighbours, and none is empty. */
export interface TranslationMarkup {
  readonly tokens: readonly MarkupToken[];
}

export type TranslationMarkupReading =
  /** No tag and no entity: the entry is its words. `markup` reads them all the same, for a place that prints them as HTML. */
  | { readonly kind: 'plain'; readonly markup: TranslationMarkup }
  | { readonly kind: 'markup'; readonly markup: TranslationMarkup }
  /** Markup that is not safely typed over; `words` is what a visitor reads, as far as it can be told, and `tag` what stood in the way. */
  | { readonly kind: 'unsafe'; readonly tag: string; readonly words: string };

// Tags that only style or mark the words they stand around. Everything else (a block, a list, a script, an image, a
// form control) changes what the entry is, and is the file's to edit.
const INLINE_TAGS: ReadonlySet<string> = new Set([
  'a',
  'abbr',
  'b',
  'bdi',
  'bdo',
  'cite',
  'code',
  'data',
  'dfn',
  'em',
  'i',
  'kbd',
  'mark',
  'nobr',
  'q',
  's',
  'samp',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'time',
  'u',
  'var',
  'wbr',
]);

// The named entities a hand-written text uses. One this table lacks is left as the characters it is written with.
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
  shy: '\u00AD',
  ensp: '\u2002',
  emsp: '\u2003',
  thinsp: '\u2009',
  zwnj: '\u200C',
  zwj: '\u200D',
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  sbquo: '\u201A',
  ldquo: '\u201C',
  rdquo: '\u201D',
  bdquo: '\u201E',
  bull: '\u2022',
  hellip: '\u2026',
  laquo: '\u00AB',
  raquo: '\u00BB',
  middot: '\u00B7',
  copy: '\u00A9',
  reg: '\u00AE',
  trade: '\u2122',
  deg: '\u00B0',
  times: '\u00D7',
  euro: '\u20AC',
  auml: '\u00E4',
  ouml: '\u00F6',
  uuml: '\u00FC',
  Auml: '\u00C4',
  Ouml: '\u00D6',
  Uuml: '\u00DC',
  szlig: '\u00DF',
  eacute: '\u00E9',
  aacute: '\u00E1',
  iacute: '\u00ED',
  oacute: '\u00F3',
  uacute: '\u00FA',
  ntilde: '\u00F1',
  Ntilde: '\u00D1',
  acirc: '\u00E2',
  ecirc: '\u00EA',
  ocirc: '\u00F4',
  ugrave: '\u00F9',
  larr: '\u2190',
  rarr: '\u2192',
  egrave: '\u00E8',
  agrave: '\u00E0',
  ccedil: '\u00E7',
};

const TAG = /<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/y;
const ENTITY = /&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/y;
const BREAK_DEFAULT = '<br>';
const CODE_POINT_MAX = 0x10ffff;

// The character an entity's name or number stands for, or undefined when it names none this module knows.
function entityCharacter(body: string): string | undefined {
  if (!body.startsWith('#')) {
    return Object.hasOwn(NAMED_ENTITIES, body) ? NAMED_ENTITIES[body] : undefined;
  }
  const hexadecimal = body.charAt(1) === 'x' || body.charAt(1) === 'X';
  const point = Number.parseInt(body.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
  // A surrogate half is no character of its own, and nothing is written as U+0000.
  const valid = Number.isInteger(point) && point > 0 && point <= CODE_POINT_MAX && (point < 0xd800 || point > 0xdfff);
  return valid ? String.fromCodePoint(point) : undefined;
}

/** An entry read as words and inline tags, as plain words, or as markup that is not typed over. */
export function readTranslationMarkup(html: string): TranslationMarkupReading {
  const tokens: MarkupToken[] = [];
  let characters: MarkupCharacter[] = [];
  let marked = false;
  let unsafe: string | undefined;
  const closeText = (): void => {
    if (characters.length > 0) {
      tokens.push({ kind: 'text', characters });
      characters = [];
    }
  };
  // Every pass moves `at` forward by at least one character, so the walk ends with the entry.
  for (let at = 0; at < html.length;) {
    const character = html.charAt(at);
    if (character === '<') {
      if (html.startsWith('<!--', at)) {
        const end = html.indexOf('-->', at + 4);
        unsafe ??= '<!-- -->';
        at = end === -1 ? html.length : end + 3;
        continue;
      }
      TAG.lastIndex = at;
      const tag = TAG.exec(html);
      if (tag !== null) {
        const name = (tag[2] ?? '').toLowerCase();
        closeText();
        marked = true;
        if (name === 'br') {
          tokens.push({ kind: 'break', raw: tag[0] });
        } else {
          tokens.push({ kind: 'tag', raw: tag[0] });
          if (!INLINE_TAGS.has(name)) {
            unsafe ??= `<${name}>`;
          }
        }
        at += tag[0].length;
        continue;
      }
    } else if (character === '&') {
      ENTITY.lastIndex = at;
      const entity = ENTITY.exec(html);
      const plain = entity === null ? undefined : entityCharacter(entity[1] ?? '');
      if (entity !== null) {
        // Any entity makes the entry markup, so only what is typed over is ever rewritten. One this module cannot
        // name the character of stays the characters it is written with, each kept as written.
        marked = true;
        if (plain !== undefined) {
          characters.push({ plain, raw: entity[0] });
          at += entity[0].length;
          continue;
        }
      }
    }
    // A code point is one character of the words, whether it takes one unit or two.
    const point = html.codePointAt(at);
    const whole = point === undefined ? character : String.fromCodePoint(point);
    characters.push({ plain: whole, raw: whole });
    at += whole.length;
  }
  closeText();
  if (unsafe !== undefined) {
    return { kind: 'unsafe', tag: unsafe, words: translationMarkupPlain({ tokens }) };
  }
  return marked ? { kind: 'markup', markup: { tokens } } : { kind: 'plain', markup: { tokens } };
}

/** The words a visitor reads: every tag left out, a `<br>` as a line break. */
export function translationMarkupPlain(markup: TranslationMarkup): string {
  return markup.tokens
    .map((token) => (token.kind === 'text' ? token.characters.map((entry) => entry.plain).join('') : token.kind === 'break' ? '\n' : ''))
    .join('');
}

function serialized(tokens: readonly MarkupToken[]): string {
  return tokens.map((token) => (token.kind === 'text' ? token.characters.map((entry) => entry.raw).join('') : token.raw)).join('');
}

// A typed character as the entry writes it: markup's own characters as entities, a non-breaking space by its name.
function typedCharacter(plain: string): MarkupCharacter {
  switch (plain) {
    case '&':
      return { plain, raw: '&amp;' };
    case '<':
      return { plain, raw: '&lt;' };
    case '>':
      return { plain, raw: '&gt;' };
    case '\u00A0':
      return { plain, raw: '&nbsp;' };
    default:
      return { plain, raw: plain };
  }
}

// Typed words as tokens: text, with a break for every line break typed. A carriage return is no character of the words.
function typedTokens(points: readonly string[], breakRaw: string): MarkupToken[] {
  const tokens: MarkupToken[] = [];
  let characters: MarkupCharacter[] = [];
  for (const point of points) {
    if (point === '\n') {
      if (characters.length > 0) {
        tokens.push({ kind: 'text', characters });
        characters = [];
      }
      tokens.push({ kind: 'break', raw: breakRaw });
    } else if (point !== '\r') {
      characters.push(typedCharacter(point));
    }
  }
  if (characters.length > 0) {
    tokens.push({ kind: 'text', characters });
  }
  return tokens;
}

// Neighbouring text tokens as one, and none empty: the shape every reading has.
function settled(tokens: readonly MarkupToken[]): MarkupToken[] {
  const out: MarkupToken[] = [];
  for (const token of tokens) {
    const last = out[out.length - 1];
    if (token.kind !== 'text') {
      out.push(token);
    } else if (token.characters.length === 0) {
      continue;
    } else if (last?.kind === 'text') {
      out[out.length - 1] = { kind: 'text', characters: [...last.characters, ...token.characters] };
    } else {
      out.push(token);
    }
  }
  return out;
}

const pointsOf = (text: string): string[] => Array.from(text.replaceAll('\r', ''));

/** One part of the words that changed: `[start, end)` of the words before is taken out, and `typed` stands in its place. */
interface Change {
  readonly start: number;
  readonly end: number;
  readonly typed: readonly string[];
  /**
   * For words typed exactly where two texts meet: `after` when a word starts there (`berg` made `Zuberg`, or a word
   * put before it), `before` when a word ends there (`Schritt` made `Schritte`, or a word put after it). Undefined:
   * the place does not say.
   */
  readonly side: 'before' | 'after' | undefined;
}

const WORD_CHARACTER = /[\p{L}\p{N}]/u;

// The words as what a person reads as units: each run of letters and digits, and every other character on its own.
function unitsOf(points: readonly string[]): string[][] {
  const units: string[][] = [];
  let word: string[] = [];
  for (const point of points) {
    if (WORD_CHARACTER.test(point)) {
      word.push(point);
    } else {
      if (word.length > 0) {
        units.push(word);
        word = [];
      }
      units.push([point]);
    }
  }
  if (word.length > 0) {
    units.push(word);
  }
  return units;
}

// One changed stretch narrowed to the characters that differ: what it shares at its start and end stays where it is.
function narrowed(before: readonly string[], start: number, end: number, typed: readonly string[]): Change | undefined {
  let prefix = 0;
  const shared = Math.min(end - start, typed.length);
  while (prefix < shared && before[start + prefix] === typed[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (suffix < shared - prefix && before[end - 1 - suffix] === typed[typed.length - 1 - suffix]) {
    suffix++;
  }
  const from = start + prefix;
  const to = end - suffix;
  const rest = typed.slice(prefix, typed.length - suffix);
  if (from === to && rest.length === 0) {
    return undefined;
  }
  // Only what was typed is left. Standing right before a word, it begins that word or leads up to it; right after one,
  // it ends it or follows it. In the middle of a word, or between spaces and signs, where it stands says nothing.
  const wordAt = (place: number): boolean => WORD_CHARACTER.test(before[place] ?? '');
  const pure = from === to;
  const side = !pure || wordAt(from) === wordAt(from - 1) ? undefined : wordAt(from) ? 'after' : 'before';
  return { start: from, end: to, typed: rest, side };
}

/** A stretch of the units before and of the units after that stand for each other: `[leftStart, leftEnd)` and `[rightStart, rightEnd)`. */
interface Stretch {
  readonly leftStart: number;
  readonly leftEnd: number;
  readonly rightStart: number;
  readonly rightEnd: number;
}

// The words that hold two stretches together: those each side holds exactly once, taken in the longest run that
// keeps their order on both sides. A word written twice could stand for either of its places, and holds nothing.
function anchorsIn(left: readonly string[], right: readonly string[], stretch: Stretch): { readonly left: number; readonly right: number }[] {
  const seen = new Map<string, { leftAt: number; leftCount: number; rightAt: number; rightCount: number }>();
  for (let at = stretch.leftStart; at < stretch.leftEnd; at++) {
    const word = left[at] ?? '';
    const known = seen.get(word) ?? { leftAt: at, leftCount: 0, rightAt: -1, rightCount: 0 };
    known.leftCount++;
    seen.set(word, known);
  }
  for (let at = stretch.rightStart; at < stretch.rightEnd; at++) {
    const known = seen.get(right[at] ?? '');
    if (known !== undefined) {
      known.rightAt = at;
      known.rightCount++;
    }
  }
  // In the order they stand before (a Map keeps the order words were first seen in), each with its place after.
  const pairs = [...seen]
    .filter(([word, known]) => known.leftCount === 1 && known.rightCount === 1 && WORD_CHARACTER.test(word.charAt(0)))
    .map(([, known]) => ({ left: known.leftAt, right: known.rightAt }));
  // The longest run whose places after rise too: each pair is put on the first pile whose top stands after it, and
  // remembers the top of the pile before, so the run is read back from the last pile.
  const tops: number[] = [];
  const previous: number[] = [];
  for (const [index, pair] of pairs.entries()) {
    let low = 0;
    let high = tops.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if ((pairs[tops[middle] ?? 0]?.right ?? 0) < pair.right) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    previous[index] = low === 0 ? -1 : (tops[low - 1] ?? -1);
    tops[low] = index;
  }
  const run: { readonly left: number; readonly right: number }[] = [];
  for (let index = tops[tops.length - 1] ?? -1; index >= 0; index = previous[index] ?? -1) {
    const pair = pairs[index];
    if (pair !== undefined) {
      run.unshift(pair);
    }
  }
  return run;
}

// What changed between the words before and after, as few and as small parts as can be told. The words both hold
// once, in the same order, stay; what lies between them is looked at again on its own, and where nothing holds the
// two sides together it is one change. Two edits made before the words are written (one inside a styled span, one
// after it) are then two changes, each laid over the text it was made in. Only whole words hold the sides together:
// a space or a comma that happens to stand in both says nothing about what was typed.
function changesBetween(before: readonly string[], after: readonly string[]): Change[] {
  const leftUnits = unitsOf(before);
  const rightUnits = unitsOf(after);
  const left = leftUnits.map((unit) => unit.join(''));
  const right = rightUnits.map((unit) => unit.join(''));
  // Where each unit starts among the characters, with the end of the last one.
  const startsOf = (units: readonly (readonly string[])[]): number[] => {
    const starts = [0];
    for (const unit of units) {
      starts.push((starts[starts.length - 1] ?? 0) + unit.length);
    }
    return starts;
  };
  const leftAt = startsOf(leftUnits);
  const rightAt = startsOf(rightUnits);
  const changes: Change[] = [];
  // Every stretch put back is smaller than the one it was cut from, by the word that cut it: the walk ends.
  const pending: Stretch[] = [{ leftStart: 0, leftEnd: left.length, rightStart: 0, rightEnd: right.length }];
  for (let stretch = pending.pop(); stretch !== undefined; stretch = pending.pop()) {
    if (stretch.leftStart === stretch.leftEnd && stretch.rightStart === stretch.rightEnd) {
      continue;
    }
    const anchors = anchorsIn(left, right, stretch);
    if (anchors.length === 0) {
      const typed = after.slice(rightAt[stretch.rightStart] ?? 0, rightAt[stretch.rightEnd] ?? after.length);
      const change = narrowed(before, leftAt[stretch.leftStart] ?? 0, leftAt[stretch.leftEnd] ?? before.length, typed);
      if (change !== undefined) {
        changes.push(change);
      }
      continue;
    }
    let leftStart = stretch.leftStart;
    let rightStart = stretch.rightStart;
    for (const anchor of anchors) {
      pending.push({ leftStart, leftEnd: anchor.left, rightStart, rightEnd: anchor.right });
      leftStart = anchor.left + 1;
      rightStart = anchor.right + 1;
    }
    pending.push({ leftStart, leftEnd: stretch.leftEnd, rightStart, rightEnd: stretch.rightEnd });
  }
  return changes.sort((one, other) => one.start - other.start);
}

const SPACE = /\s/;

/**
 * The entry with its words changed to `next`, as typed over `translationMarkupPlain`. Each part that changed is taken
 * out of the text it stands in, and what was typed is written where that part began. Tags are never removed or moved;
 * a `<br>` goes only when its line break was typed over. Words typed exactly where two texts meet join the text
 * whose word they stand against (before a styled word they are styled with it, after one too); else the text they
 * are not parted from by a space; and the text before when neither says.
 */
export function translationMarkupWithPlain(markup: TranslationMarkup, next: string): string {
  const before = pointsOf(translationMarkupPlain(markup));
  const changes = changesBetween(before, pointsOf(next));
  if (changes.length === 0) {
    return serialized(markup.tokens);
  }
  const breakRaw = markup.tokens.find((token) => token.kind === 'break')?.raw ?? BREAK_DEFAULT;
  // Where each token's words start and end among the words.
  const spans: { readonly token: MarkupToken; readonly start: number; readonly end: number }[] = [];
  let position = 0;
  for (const token of markup.tokens) {
    const length = token.kind === 'text' ? token.characters.length : token.kind === 'break' ? 1 : 0;
    spans.push({ token, start: position, end: position + length });
    position += length;
  }
  assert(position === before.length, 'Every character of the words belongs to one token');
  const texts = spans.filter((span) => span.token.kind === 'text');
  // What is typed, by the text it goes into and the place in it; and, where no text stands there (an entry of tags
  // only, words typed after a last `<br>`), by the token it follows, as a text of its own.
  const into = new Map<MarkupToken, Map<number, MarkupToken[]>>();
  const own = new Map<number, MarkupToken[]>();
  const removed = (place: number): boolean => changes.some((change) => change.start <= place && place < change.end);
  for (const change of changes) {
    const typed = typedTokens(change.typed, breakRaw);
    if (typed.length === 0) {
      continue;
    }
    const inside = change.end > change.start ? texts.find((span) => span.start <= change.start && change.start < span.end) : undefined;
    const left = texts.find((span) => span.start < change.start && change.start <= span.end);
    const right = texts.find((span) => span.start === change.start);
    const first = change.typed[0] ?? '';
    const last = change.typed[change.typed.length - 1] ?? '';
    const joinsRight = SPACE.test(last) && !SPACE.test(first);
    const between = change.side === 'after' ? right : change.side === 'before' ? left : joinsRight ? right : left;
    const target = inside ?? (left !== undefined && right !== undefined ? between : (left ?? right));
    if (target === undefined) {
      const after = spans.reduce((found, span, index) => (span.token.kind !== 'tag' && span.end <= change.start ? index : found), -1);
      own.set(after, [...(own.get(after) ?? []), ...typed]);
    } else {
      const places = into.get(target.token) ?? new Map<number, MarkupToken[]>();
      const at = change.start - target.start;
      places.set(at, [...(places.get(at) ?? []), ...typed]);
      into.set(target.token, places);
    }
  }
  const out: MarkupToken[] = [...(own.get(-1) ?? [])];
  for (const [index, span] of spans.entries()) {
    const { token, start } = span;
    if (token.kind === 'tag') {
      out.push(token);
    } else if (token.kind === 'break') {
      // A `<br>` goes only when its own line break was typed over.
      if (!removed(start)) {
        out.push(token);
      }
    } else {
      const places = into.get(token);
      let kept: MarkupCharacter[] = [];
      for (let at = 0; at <= token.characters.length; at++) {
        const typed = places?.get(at);
        if (typed !== undefined) {
          out.push({ kind: 'text', characters: kept }, ...typed);
          kept = [];
        }
        const character = token.characters[at];
        if (character !== undefined && !removed(start + at)) {
          kept.push(character);
        }
      }
      out.push({ kind: 'text', characters: kept });
    }
    out.push(...(own.get(index) ?? []));
  }
  return serialized(settled(out));
}

/** The entry's texts as a page holds them, one per text node, in order: what the canvas finds by position. */
export function translationMarkupRuns(markup: TranslationMarkup): string[] {
  return markup.tokens.flatMap((token) => (token.kind === 'text' ? [token.characters.map((entry) => entry.plain).join('')] : []));
}

/** The entry with its text number `index` (as `translationMarkupRuns` counts them) changed to `typed`; undefined when it has no such text. */
export function translationMarkupWithRun(markup: TranslationMarkup, index: number, typed: string): string | undefined {
  assert(Number.isInteger(index), 'A text is named by its whole number');
  const breakRaw = markup.tokens.find((token) => token.kind === 'break')?.raw ?? BREAK_DEFAULT;
  let seen = 0;
  let found = false;
  const out: MarkupToken[] = [];
  for (const token of markup.tokens) {
    if (token.kind !== 'text') {
      out.push(token);
      continue;
    }
    if (seen === index) {
      out.push(...typedTokens(pointsOf(typed), breakRaw));
      found = true;
    } else {
      out.push(token);
    }
    seen++;
  }
  return found ? serialized(settled(out)) : undefined;
}

/** Words as an entry printed as HTML writes them, where the entry has no markup yet: nothing typed becomes a tag or an entity. */
export function translationMarkupOfWords(words: string): string {
  return serialized(typedTokens(pointsOf(words), BREAK_DEFAULT));
}
