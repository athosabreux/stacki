// How the Variables panel names and arranges a project's stylesheets the way Webflow arranges its variable
// collections: a file is a collection with a readable name (`/* @collection Primitives */`, else its file name in
// words), ordered by `@order` where the site gives one; a set of rules that are modes of one theme names its columns
// by the mode ("Base", "Dark") rather than by the selector; a `@media` width override is a breakpoint column of the
// rule it overrides ("Tablet"); and a rule that only an element reads (`.hero { --hero-width: … }`) is local, kept
// out of the list until the person asks for local variables. Everything here reads what the site wrote; nothing is
// written to its files.
import { assert } from '../../shared/core/assert';
import type { Rule } from './cssVarRead';

/** What a stylesheet is called in the panel, and where it sorts. */
export interface CollectionName {
  readonly title: string;
  /** From `@order <n>`; absent when the file gives none, which keeps the file where the scan found it. */
  readonly order?: number;
}

/** A breakpoint a `@media` width rule stands for. `id` is a Webflow breakpoint the panel names in its language, or the width itself. */
export interface Breakpoint {
  readonly id: 'tablet' | 'mobileLandscape' | 'mobile' | `min-${number}` | `max-${number}`;
  /** The name in English, or the width (`≥ 1280px`), for a reader with no catalog (the panel translates the known ones). */
  readonly label: string;
  /** Where the column sorts after the base one: wider screens first, as Webflow lists its breakpoints. */
  readonly rank: number;
}

/** The name and order the comments at the top of a stylesheet give it, else its file name in words. */
export function collectionOf(text: string, fileName: string): CollectionName {
  const comments = leadingComments(text);
  const tagged = comments.map((body) => /@collection[ \t]+([^@\n]*?)[ \t]*(?=@\w|\*\/|\n|$)/.exec(body)?.[1]?.trim()).find((name) => !!name);
  const headed = comments.map(collectionHeading).find((name) => name !== undefined);
  const ordered = comments.map((body) => /@order[ \t]+(-?\d+(?:\.\d+)?)\b/.exec(body)?.[1]).find((order) => order !== undefined);
  const order = ordered === undefined ? undefined : Number(ordered);
  return {
    title: tagged ?? headed ?? humanizedFileName(fileName),
    ...(order === undefined || !Number.isFinite(order) ? {} : { order }),
  };
}

/** A file name as words: `primitives.css` → "Primitives", `rec-sections.css` → "Rec sections", `baseStyles.css` → "Base Styles". */
export function humanizedFileName(fileName: string): string {
  const stem = fileName.replace(/\.[^.]*$/, '');
  const words = stem
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_.\s]+/g, ' ')
    .trim();
  return words === '' ? fileName : words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Files in collection order: those with an `@order` first, by that number, then the rest in the order they came.
 * The sort is stable, so equal orders and unordered files keep the scan's order.
 */
export function inCollectionOrder<T extends { readonly order?: number }>(files: readonly T[]): T[] {
  const sorted = [...files].sort((left, right) => (left.order ?? Number.POSITIVE_INFINITY) - (right.order ?? Number.POSITIVE_INFINITY));
  assert(sorted.length === files.length, 'inCollectionOrder: every file is kept');
  return sorted;
}

/**
 * Titles told apart: where two files read the same ("Theme" in `styles/` and `styles/tokens/`), each gets its folder
 * after it, "Theme (tokens)", so a row never names two files.
 */
export function distinctTitles<T extends { readonly rel: string; readonly title: string }>(files: readonly T[]): T[] {
  const counts = new Map<string, number>();
  for (const file of files) {
    counts.set(file.title, (counts.get(file.title) ?? 0) + 1);
  }
  return files.map((file) => {
    if ((counts.get(file.title) ?? 0) < 2) {
      return file;
    }
    const folder = file.rel.split('/').slice(0, -1).at(-1);
    return folder === undefined ? file : { ...file, title: `${file.title} (${folder})` };
  });
}

// `:root`, `html`, `body`, `:host` and `*` reach the whole page (or the whole component a `:host` is).
const ROOT_SELECTOR = /^(?::root|html|body|:host|\*)$/i;
// `:root[data-theme="dark"]`, `html.dark`: the page in one of its modes.
const ROOT_MODE = /^(?::root|html|body|:host)(?:\[[^\]]+\]|\.[\w-]+)+$/i;
// A class or attribute that names a theme or a color mode: `.dark`, `.theme-light`, `.color-mode-base`, `[data-theme="dark"]`.
const MODE_WORD = /(?:^|[-_])(?:theme|mode|scheme|dark|light)(?:[-_]|$)/i;
// A selector that is nothing but one class or one attribute, optionally on the page's root: what a mode is named after.
// Its class is the first capture; an attribute's name the second and its value the third.
const SIMPLE_MODE = /^(?::root|html|body)?(?:\.([\w-]+)|\[\s*([\w-]+)\s*[~|^$*]?=\s*["']?([\w-]+)["']?\s*\])$/i;

/**
 * Whether a rule's variables are local to the elements its selector picks: not the page's root, and not a theme or
 * color mode the page switches to. `.hero-home_thumbs { --hero-thumbs-width: … }` is; `:root`, `.dark` and
 * `[data-theme="dark"]` are not.
 */
export function isLocalRule(rule: Pick<Rule, 'selectors' | 'selector'>): boolean {
  const selectors = rule.selectors.length > 0 ? rule.selectors : [rule.selector];
  return !selectors.some((written) => {
    const selector = written.trim();
    if (ROOT_SELECTOR.test(selector) || ROOT_MODE.test(selector)) {
      return true;
    }
    // Only a selector that is one class or attribute names a mode; `.dark .card` is the cards inside one.
    const simple = SIMPLE_MODE.exec(selector);
    return simple !== null && [simple[1], simple[2], simple[3]].some((word) => word !== undefined && MODE_WORD.test(word));
  });
}

/**
 * The column names of a set of rules that are modes of one another, as Webflow names modes: the word each rule's
 * class or attribute adds (`.theme-light`/`.theme-dark` → "Light"/"Dark", `[data-theme="dark"]` → "Dark"), and
 * "Base" for the page's root (`:root`) where the rule has no class of its own. Undefined where a rule has no such
 * word or two would read the same; the caller keeps its own labels then.
 */
export function modeLabels(rules: readonly Pick<Rule, 'selectors' | 'selector'>[]): string[] | undefined {
  const words = rules.map(modeWordOf);
  if (words.some((word) => word === undefined)) {
    return undefined;
  }
  const named = words.filter((word): word is string => word !== undefined && word !== BASE);
  const stem = sharedLeadingWords(named);
  const labels = words.map((word) => {
    if (word === undefined || word === BASE) {
      return BASE;
    }
    const rest = stem.length > 0 && word.length > stem.length ? word.slice(stem.length).trim() : word;
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  });
  return new Set(labels).size === labels.length ? labels : undefined;
}

const BASE = 'Base';

// A rule's mode in words: its first simple class or attribute value ("Color mode dark"), else "Base" when it is the
// page's root, else nothing.
function modeWordOf(rule: Pick<Rule, 'selectors' | 'selector'>): string | undefined {
  const selectors = (rule.selectors.length > 0 ? rule.selectors : [rule.selector]).map((selector) => selector.trim());
  for (const selector of selectors) {
    const simple = SIMPLE_MODE.exec(selector);
    const word = simple?.[1] ?? simple?.[3];
    if (word !== undefined) {
      return word.replace(/[-_]+/g, ' ').trim();
    }
  }
  return selectors.some((selector) => ROOT_SELECTOR.test(selector)) ? BASE : undefined;
}

// The words every label starts with ("color mode" of "color mode base" and "color mode dark"); none for one label.
function sharedLeadingWords(labels: readonly string[]): string {
  const first = labels[0];
  if (first === undefined || labels.length < 2) {
    return '';
  }
  const words = first.split(/\s+/);
  let shared = 0;
  while (shared < words.length - 1 && labels.every((label) => label.split(/\s+/)[shared] === words[shared])) {
    shared++;
  }
  return words.slice(0, shared).join(' ');
}

// A `@media` rule that only bounds the viewport width: `@media screen and (max-width: 991px)`.
const WIDTH_QUERY = /^@media\s+(?:(?:only\s+)?screen\s+and\s+)?\(\s*(max|min)-width\s*:\s*(\d+(?:\.\d+)?)(px|em|rem)\s*\)\s*$/i;
// Webflow's breakpoints, by the widest screen each one covers (its `max-width`).
const WEBFLOW_WIDTHS = [
  { below: 480, id: 'mobile', label: 'Mobile' },
  { below: 768, id: 'mobileLandscape', label: 'Mobile landscape' },
  { below: 992, id: 'tablet', label: 'Tablet' },
] as const;
// An `em` is the browser's 16px in a media query, whatever the page sets its root font to.
const EM_PIXELS = 16;

/** The breakpoint a rule's at-rules make it, when they are one width query and nothing else. */
export function breakpointOf(context: readonly string[]): Breakpoint | undefined {
  const [only, ...more] = context;
  if (only === undefined || more.length > 0) {
    return undefined;
  }
  const query = WIDTH_QUERY.exec(only.trim());
  if (query === null) {
    return undefined;
  }
  const bound = (query[1] ?? '').toLowerCase();
  const amount = Number(query[2]);
  const unit = (query[3] ?? 'px').toLowerCase();
  const pixels = unit === 'px' ? amount : amount * EM_PIXELS;
  const written = `${query[2] ?? ''}${unit}`;
  if (bound === 'min') {
    // Wider screens come first, so a smaller minimum sorts later; all of them before the base column's narrower ones.
    return { id: `min-${pixels}`, label: `≥ ${written}`, rank: -pixels };
  }
  const known = WEBFLOW_WIDTHS.find((width) => pixels < width.below);
  // Narrower screens sort later: the rank grows as the width shrinks.
  const rank = 1_000_000 - pixels;
  return known === undefined ? { id: `max-${pixels}`, label: `≤ ${written}`, rank } : { id: known.id, label: known.label, rank };
}

// The comments before a stylesheet's first rule, without their `/*` and `*/`.
function leadingComments(text: string): string[] {
  const comments: string[] = [];
  let at = 0;
  // Each pass consumes one comment, so the walk ends within the text.
  while (at < text.length) {
    const rest = text.slice(at);
    const space = /^\s*/.exec(rest)?.[0].length ?? 0;
    if (!rest.startsWith('/*', space)) {
      break;
    }
    const close = text.indexOf('*/', at + space + 2);
    if (close === -1) {
      break;
    }
    comments.push(text.slice(at + space + 2, close));
    at = close + 2;
  }
  return comments;
}

// A comment whose first written line is "Collection: Primitives".
function collectionHeading(body: string): string | undefined {
  const line = body
    .split('\n')
    .map((text) => text.replace(/^\s*\*?\s*/, '').trim())
    .find((text) => /[\p{L}\p{N}]/u.test(text));
  const name = line === undefined ? undefined : /^collection\s*:\s*(.+)$/i.exec(line)?.[1]?.trim();
  return name === undefined || name === '' ? undefined : name;
}
