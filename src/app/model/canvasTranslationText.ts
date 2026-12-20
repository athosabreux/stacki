// Translation texts on the canvas: `{t("nav.home")}`, an element's HTML (`<h1 set:html={t("hero.title")} />`) and a prop
// fed by one (`heading={t("card.title")}`, or a component's own default), offered as words to type in the language the
// canvas shows. Typing writes that language's entry in the site's dictionary; where
// the language has none yet it shows the primary language's words (inherited, Webflow's model) and typing creates its
// entry. The reading is src/editor/translationText.ts (pure); this module is the part that touches the canvas and the
// files: one target per text, the write as one undo step, and the toast that names what changed.
//
// A translation text sits beside the texts canvasBoundText.ts traces and never competes with them: a call is not a
// path, so that tracing either skips it or, for a const set to a call, refuses it by name. The host drops that refusal
// for every text offered here (desktopCanvasText.ts).

import type { CanvasBoundText, CanvasSourceNode, CanvasTextEdit } from '../../features/preview/canvasTextSource';
import { canvasTextTarget } from '../../features/preview/canvasTextSource';
import type { CanvasTextDocument } from '../../features/preview/useCanvasText';
import { requestCanvasTextRefresh } from '../../features/preview/canvasTextRefresh';
import { CANVAS_TEXT_LIMIT } from '../../../shared/properties/canvasText';
import type { Attr } from '../../../shared/page/pageNode';
import { assert } from '../../../shared/core/assert';
import {
  createTranslationResolver,
  removeTranslationText,
  shownWords,
  writeTranslationText,
  type TranslationInstance,
  type TranslationLocales,
  type TranslationResolver,
  type TranslationText,
} from '../../editor/translationText';
import { readTranslationSettings, TRANSLATION_SETTINGS_FILE, type TranslationSettings } from '../../editor/translationSettings';
import { readTranslationMarkup, translationMarkupRuns, translationMarkupWithPlain, translationMarkupWithRun } from '../../editor/translationMarkup';
import { canvasTypedText } from '../../ui/canvasTextDraft';
import { reportActionToast } from '../../ui/errorNotices';
import { toastTicket } from '../../ui/toastRelevance';
import type { BoundPropText, BoundTextHost } from './canvasBoundText';

/** What the host says about the site's languages, and what it remembers between readings. */
export interface TranslationHost {
  /** Which language the canvas shows now, or undefined on a site in one language. */
  readonly locales: () => TranslationLocales | undefined;
  /**
   * The complaint last made about `.stacki/i18n.json`, held by whoever owns the readings (a window, a test) so the same
   * broken file is said once and not on every rebuild of the catalog.
   */
  readonly settingsIssue: { current: string | undefined };
}

/** The words this module raises, in the person's language. */
export interface TranslationWords {
  /** Where the words are written, for the cue over the text: the key and the language, and the primary one when inherited. */
  readonly place: (text: TranslationText) => string;
  readonly saved: (path: string, file: string) => string;
  readonly undo: string;
  readonly sourceChanged: string;
  /** The language has no entry the editor can add (a language the dictionary has no part for, a YAML file). */
  readonly readOnly: (text: TranslationText) => string;
  /** `.stacki/i18n.json` cannot be read: said once, and the texts are read as if it were not there. */
  readonly settingsInvalid: (reason: string) => string;
}

/** The part of a document a translation write needs: the open file, and the way to change it as one history step. */
export type TranslationDocument = Pick<CanvasTextDocument, 'file' | 'source' | 'apply' | 'report'> & {
  /** For a component read for an instance on the canvas: what that instance hands it (translationText.ts TranslationInstance). */
  readonly instance?: TranslationInstance | undefined;
};

/**
 * What an instance hands its component, by prop, as the component's reading needs it: nothing, the request's own
 * value (as `request` says of the code the page writes), or anything else. A spread may hand anything.
 */
export function instancePasses(props: Readonly<Record<string, Attr>> | undefined, request: (expression: string) => boolean): TranslationInstance {
  const spread = Object.values(props ?? {}).some((attr) => attr.type === 'spread');
  return {
    passes: (prop) => {
      const attr = props !== undefined && Object.hasOwn(props, prop) ? props[prop] : undefined;
      if (attr === undefined) {
        return spread ? 'other' : 'nothing';
      }
      return attr.type === 'expr' && request(attr.value) ? 'request' : 'other';
    },
  };
}

/**
 * A file beside the open one as the document its translation calls are read in: a component whose defaults an instance
 * shows (`heading = t("card.title", locale)`). Its calls are bound by its own frontmatter, and a dictionary kept in
 * that file itself is written through the host as any file beside the page is, never through the open page's history
 * of edits to its own text.
 */
export function besideTranslationDocument(
  file: string,
  source: string,
  host: BoundTextHost,
  words: Pick<TranslationWords, 'sourceChanged'>,
  report: TranslationDocument['report'],
  instance?: TranslationInstance,
): TranslationDocument {
  return {
    file,
    source,
    instance,
    apply: async (next) => {
      const write = host.writeModule;
      if (write === undefined) {
        throw new Error(words.sourceChanged);
      }
      await write({ file, before: source, after: next });
      requestCanvasTextRefresh();
    },
    report,
  };
}

/** One reading of the project's translations for one state of the open file: every text asks the same resolver. */
export interface TranslationSession {
  /** The translation an expression reads, or undefined: not one, or the site is in one language. */
  readonly resolve: (expression: string) => Promise<TranslationText | undefined>;
  /** Whether `expression` is the language of the request in the file read (`locale`, `Astro.currentLocale`). */
  readonly rendersIn: (expression: string) => Promise<boolean>;
  /** `resolve` over the files as they are at that moment, not as this reading first found them: what a write made after another reads. */
  readonly resolveAgain: (expression: string) => Promise<TranslationText | undefined>;
}

// A settings file that does not parse is said once per message, and the texts are read as if it were not there.
async function settingsOf(
  document: TranslationDocument,
  host: BoundTextHost,
  translations: TranslationHost,
  words: TranslationWords,
): Promise<TranslationSettings | undefined> {
  const read = readTranslationSettings(await host.readFile(TRANSLATION_SETTINGS_FILE));
  const issue = translations.settingsIssue;
  if (read.ok) {
    issue.current = undefined;
    return read.value;
  }
  if (issue.current !== read.error) {
    issue.current = read.error;
    document.report(words.settingsInvalid(read.error));
  }
  return undefined;
}

export function translationSession(
  document: TranslationDocument,
  host: BoundTextHost,
  translations: TranslationHost,
  words: TranslationWords,
): TranslationSession {
  let resolver: Promise<TranslationResolver | undefined> | undefined;
  const start = async (): Promise<TranslationResolver | undefined> => {
    const locales = translations.locales();
    if (locales === undefined) {
      return undefined;
    }
    return createTranslationResolver({
      page: { file: document.file, text: document.source },
      readModule: host.readModule,
      readFile: host.readFile,
      locales,
      settings: await settingsOf(document, host, translations, words),
      instance: document.instance,
    });
  };
  return {
    resolve: async (expression) => {
      resolver ??= start();
      return (await resolver)?.resolve(expression);
    },
    rendersIn: async (expression) => {
      resolver ??= start();
      return (await resolver)?.rendersIn(expression) ?? false;
    },
    resolveAgain: async (expression) => (await start())?.resolve(expression),
  };
}

interface Printed {
  readonly node: CanvasSourceNode;
  readonly parent: CanvasSourceNode;
  readonly expression: string;
}

/** An element whose whole content is one expression's HTML: `<h1 set:html={txt("hero.title")} />`. */
interface PrintedHTML {
  readonly element: CanvasSourceNode;
  readonly expression: string;
}

// The expression an element sets its HTML from, read from the node as the parser gives it (its attributes are not
// part of what the canvas's own text planner reads, so they are narrowed here).
function htmlExpressionOf(node: CanvasSourceNode): string | undefined {
  const props: unknown = 'props' in node ? node.props : undefined;
  if (typeof props !== 'object' || props === null || !('set:html' in props)) {
    return undefined;
  }
  const attr: unknown = props['set:html'];
  if (typeof attr !== 'object' || attr === null || !('type' in attr) || !('value' in attr)) {
    return undefined;
  }
  return attr.type === 'expr' && typeof attr.value === 'string' && attr.value.trim() !== '' ? attr.value.trim() : undefined;
}

// The elements that print an expression as their HTML, outside any loop and any other code, for the same reason.
function printedHTML(nodes: readonly CanvasSourceNode[]): PrintedHTML[] {
  const found: PrintedHTML[] = [];
  const stack: CanvasSourceNode[] = [...nodes].reverse();
  // Each node is pushed once, so the walk ends with the tree it was given.
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (node.kind === 'map' || node.kind === 'expr') {
      continue;
    }
    const expression = node.kind === 'element' ? htmlExpressionOf(node) : undefined;
    if (expression !== undefined) {
      found.push({ element: node, expression });
    }
    stack.push(...[...(node.children ?? [])].reverse());
  }
  return found;
}

/**
 * The texts of words printed as HTML, as the page holds them: one per text node, each with the words it reads and
 * what the entry becomes when that text is typed over. Words without markup are one text, written so that nothing
 * typed becomes a tag. Undefined: the entry holds markup that is not typed over (a block, a script).
 */
function htmlRuns(shown: string): readonly { readonly value: string; readonly typed: (words: string) => string }[] | undefined {
  const reading = readTranslationMarkup(shown);
  switch (reading.kind) {
    case 'plain':
      // Only what was typed over is rewritten, escaped: the rest of the entry keeps its bytes.
      return [{ value: shown, typed: (words) => translationMarkupWithPlain(reading.markup, canvasTypedText(shown, words)) }];
    case 'markup':
      return translationMarkupRuns(reading.markup).map((value, index) => ({
        value,
        // A text the markup no longer holds cannot be reached: the entry is then left as it is.
        typed: (words) => translationMarkupWithRun(reading.markup, index, canvasTypedText(value, words)) ?? shown,
      }));
    case 'unsafe':
      return undefined;
    default: {
      const exhaustive: never = reading;
      return exhaustive;
    }
  }
}

// Types over one text of words printed as HTML. The entry is read again first: a text typed just before in the same
// entry has changed it, and the words are laid over the entry as it is now, never over the one the canvas drew from.
async function commitRun(
  target: { readonly document: TranslationDocument; readonly host: BoundTextHost; readonly words: TranslationWords; readonly session: TranslationSession },
  run: { readonly expression: string; readonly index: number; readonly typed: string },
): Promise<void> {
  const { document, host, words, session } = target;
  const text = await session.resolveAgain(run.expression);
  const now = text === undefined ? undefined : htmlRuns(shownWords(text))?.[run.index];
  if (text === undefined || now === undefined) {
    throw new Error(words.sourceChanged);
  }
  await commitTranslation({ document, host, words, text, value: now.typed(run.typed) });
}

// One canvas text per text of each element that prints a translation as its HTML, found by its place in the element.
async function htmlTranslationEdits(
  document: CanvasTextDocument,
  host: BoundTextHost,
  words: TranslationWords,
  session: TranslationSession,
): Promise<CanvasTextEdit[]> {
  const edits: CanvasTextEdit[] = [];
  for (const { element, expression } of printedHTML(document.nodes)) {
    const text = await session.resolve(expression);
    const parent = element.id === undefined ? undefined : document.pathFor(element.id);
    if (text === undefined || parent === undefined) {
      continue;
    }
    const shown = shownWords(text);
    const bound = boundOf(document, host, words, text, 1);
    const runs = shown.length > CANVAS_TEXT_LIMIT || bound.kind === 'blocked' ? undefined : htmlRuns(shown);
    for (const [segment, run] of (runs ?? []).entries()) {
      if (run.value.trim() === '') {
        continue;
      }
      const path = `${parent}#${segment}`;
      edits.push({
        target: {
          kind: 'element',
          key: path,
          path,
          parent,
          value: run.value,
          label: 'Edit source',
          tag: element.name ?? '',
          siblings: [],
          nested: false,
          segment,
        },
        bound,
        apply: (typed) => commitRun({ document, host, words, session }, { expression, index: segment, typed }),
      });
    }
  }
  return edits;
}

// The expressions an element or a component prints as its text, outside any loop: a loop's copies print the same
// words, and the canvas could not say which copy was meant.
function printedExpressions(source: string, nodes: readonly CanvasSourceNode[]): Printed[] {
  const found: Printed[] = [];
  const stack: { readonly node: CanvasSourceNode; readonly parent: CanvasSourceNode | undefined }[] = nodes
    .map((node) => ({ node, parent: undefined }))
    .reverse();
  // Each node is pushed once, so the walk ends with the tree it was given.
  for (let entry = stack.pop(); entry !== undefined; entry = stack.pop()) {
    const { node, parent } = entry;
    if (node.kind === 'map') {
      continue;
    }
    if (node.kind === 'expr' && parent !== undefined && (parent.kind === 'element' || parent.kind === 'component')) {
      if (node.start !== undefined && node.end !== undefined) {
        found.push({ node, parent, expression: source.slice(node.start + 1, node.end - 1).trim() });
      }
    }
    for (const child of [...(node.children ?? [])].reverse()) {
      stack.push({ node: child, parent: node });
    }
  }
  return found;
}

/** One canvas text per translation the open file prints, in the language the canvas shows. */
export async function canvasTranslationEdits(
  document: CanvasTextDocument,
  host: BoundTextHost,
  words: TranslationWords,
  session: TranslationSession,
): Promise<CanvasTextEdit[]> {
  const texts: { readonly printed: Printed; readonly text: TranslationText }[] = [];
  for (const printed of printedExpressions(document.source, document.nodes)) {
    const text = await session.resolve(printed.expression);
    if (text !== undefined) {
      texts.push({ printed, text });
    }
  }
  const uses = new Map<string, number>();
  for (const { text } of texts) {
    uses.set(text.key, (uses.get(text.key) ?? 0) + 1);
  }
  const edits: CanvasTextEdit[] = [];
  for (const { printed, text } of texts) {
    // The words the page shows: the language's own, or the primary's where its own are missing or empty.
    const shown = shownWords(text);
    if (!shown.trim() || shown.length > CANVAS_TEXT_LIMIT) {
      continue;
    }
    const bound = boundOf(document, host, words, text, uses.get(text.key) ?? 1);
    const target = canvasTextTarget(printed.node, printed.parent, shown, 'Edit source', document.pathFor);
    if (target !== undefined) {
      edits.push({
        // A text that cannot be written has no words to match: its double click says why (canvasBoundText.ts blockedEdit).
        target: bound.kind === 'blocked' ? { ...target, value: '' } : target,
        bound,
        apply: (value) => commitTranslation({ document, host, words, text, value: canvasTypedText(shown, value) }),
      });
    }
  }
  return [...edits, ...(await htmlTranslationEdits(document, host, words, session))];
}

function boundOf(document: TranslationDocument, host: BoundTextHost, words: TranslationWords, text: TranslationText, uses: number): CanvasBoundText {
  const beside = text.file !== document.file;
  if (text.write === undefined || (beside && host.writeModule === undefined)) {
    return { kind: 'blocked', expression: words.place(text), file: text.file, reason: 'missing' };
  }
  return { kind: 'source', expression: words.place(text), file: beside ? text.file : '', uses };
}

/**
 * A prop's binding read as a translation first (`heading={t("card.title")}`), and as any other binding when it is not
 * one: the words the instance shows in the canvas's language, and the write to that language's entry.
 */
export function translationPropReader(
  context: { readonly document: TranslationDocument; readonly host: BoundTextHost; readonly words: TranslationWords; readonly session: TranslationSession },
  otherwise: (expression: string) => Promise<BoundPropText | undefined>,
): (expression: string) => Promise<BoundPropText | undefined> {
  const { document, host, words, session } = context;
  return async (expression) => {
    const code = expression.trim().replace(/^\{\s*([\s\S]*?)\s*\}$/, '$1');
    const text = await session.resolve(code);
    if (text === undefined) {
      return otherwise(expression);
    }
    const shown = shownWords(text);
    if (!shown.trim() || shown.length > CANVAS_TEXT_LIMIT) {
      return undefined;
    }
    const bound = boundOf(document, host, words, text, 1);
    // Words that hold inline markup are, where a component prints them as HTML, one text per text node (canvasPropText.ts).
    const marked = bound.kind === 'blocked' || readTranslationMarkup(shown).kind !== 'markup' ? undefined : htmlRuns(shown);
    return {
      value: bound.kind === 'blocked' ? '' : shown,
      source: `${text.file}\u0000${text.key}\u0000${text.locale}`,
      bound,
      apply: (typed) => commitTranslation({ document, host, words, text, value: canvasTypedText(shown, typed) }),
      ...(marked === undefined
        ? {}
        : {
            runs: marked.map((run, index) => ({
              value: run.value,
              apply: (typed: string) => commitRun({ document, host, words, session }, { expression: code, index, typed }),
            })),
          }),
    };
  };
}

interface Commit {
  readonly document: TranslationDocument;
  readonly host: BoundTextHost;
  readonly words: TranslationWords;
  readonly text: TranslationText;
  readonly value: string;
}

/**
 * Writes the words to the language's entry as one undo step. The words the page already shows write nothing, so looking
 * at an inherited text never creates an entry, and neither does emptying one that has none.
 */
export async function commitTranslation(commit: Commit): Promise<void> {
  const { words, text, value } = commit;
  // An entry that is empty, or missing, shows the primary's words: typing those same words back changes nothing.
  const sameAsShown = text.value === '' || text.state === 'inherited' ? value === shownWords(text) : false;
  const unchanged = value === text.value || sameAsShown || (text.state === 'inherited' && value === '');
  if (unchanged) {
    return;
  }
  const write = text.write;
  if (write === undefined) {
    throw new Error(words.readOnly(text));
  }
  await writeFile(commit, write.kind === 'replace' ? write.site.start : write.insertion.start, (before) => writeTranslationText(before, write, value));
}

/** Takes the language's own entry out, so it shows the primary language's words again. One undo step. */
export async function resetTranslation(commit: Omit<Commit, 'value'>): Promise<void> {
  const removal = commit.text.reset;
  assert(removal !== undefined, 'Only a text with an entry of its own is reset');
  const [first] = removal.cuts;
  assert(first !== undefined, 'A removal takes something out');
  await writeFile(commit, first.start, (before) => removeTranslationText(before, removal));
}

interface FreshCommit {
  readonly document: TranslationDocument;
  readonly host: BoundTextHost;
  readonly translations: TranslationHost;
  readonly words: TranslationWords;
  /** The expression the text is read from again, as the files are now. */
  readonly expression: string;
}

// The text an expression reads now. A text read earlier may describe a file as it no longer is (an edit just before
// this one changed it), and a write against it would be refused as "changed on disk".
async function readAgain(fresh: FreshCommit): Promise<TranslationText> {
  const text = await translationSession(fresh.document, fresh.host, fresh.translations, fresh.words).resolve(fresh.expression);
  if (text === undefined) {
    throw new Error(fresh.words.sourceChanged);
  }
  return text;
}

/** `commitTranslation` for the text the expression reads at the moment of the write: what the Settings panel's field does. */
export async function commitFreshTranslation(fresh: FreshCommit & { readonly value: string }): Promise<void> {
  const { document, host, words, value } = fresh;
  await commitTranslation({ document, host, words, text: await readAgain(fresh), value });
}

/** `resetTranslation` for the text the expression reads now; a text that has no entry of its own any more is left as it is. */
export async function resetFreshTranslation(fresh: FreshCommit): Promise<void> {
  const { document, host, words } = fresh;
  const text = await readAgain(fresh);
  if (text.reset !== undefined) {
    await resetTranslation({ document, host, words, text });
  }
}

// The write itself: the open file through its own history, another file through the host, then the toast with Undo.
async function writeFile(commit: Omit<Commit, 'value'>, position: number, change: (before: string) => string | undefined): Promise<void> {
  const { document, host, words, text } = commit;
  const own = text.file === document.file;
  const before = own ? document.source : await host.readFile(text.file);
  const after = before === undefined ? undefined : change(before);
  if (before === undefined || after === undefined) {
    throw new Error(words.sourceChanged);
  }
  const ticket = toastTicket();
  if (own) {
    await document.apply(after, position);
  } else {
    const write = host.writeModule;
    if (write === undefined) {
      throw new Error(words.readOnly(text));
    }
    await write({ file: text.file, before, after });
    requestCanvasTextRefresh();
  }
  const undo = host.undo;
  reportActionToast(words.saved(words.place(text), text.file), 'success', undo === undefined ? [] : [{ label: words.undo, run: undo }], {
    binding: { ticket, editsOwn: 1, selection: 'keep' },
  });
}
