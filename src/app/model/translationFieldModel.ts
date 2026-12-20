// A translation text as a field of the Settings panel (src/app/shell/translationFields.ts), in the part that needs no
// window: which props of a node can be a translation call at all, and what the field says about one that is.
import type { Attr } from '../../../shared/page/pageNode';
import type { PropField } from '../../../shared/properties/propSchema';
import { readTranslationMarkup, translationMarkupPlain, translationMarkupWithPlain } from '../../editor/translationMarkup';
import { shownWords, translationCallsIn, type TranslationText } from '../../editor/translationText';
import type { PropFieldTranslation } from '../../features/props/propFieldExtras';
import { localeName } from '../../features/siteLocales/siteLocales';
import type { Translator } from '../../lib/i18n/localeContext';
import type { TranslationWords } from './canvasTranslationText';

/** A prop and the code its value is read from: what the page writes, or the component's own default. */
export interface PropExpression {
  readonly name: string;
  readonly expression: string;
}

/** The props a node sets to an expression, by name: the only ones that can hold a translation call. */
export function expressionProps(props: Readonly<Record<string, Attr>> | undefined): readonly PropExpression[] {
  return Object.entries(props ?? {}).flatMap(([name, attr]) => (attr.type === 'expr' && attr.value.trim() !== '' ? [{ name, expression: attr.value }] : []));
}

/**
 * The props an instance leaves to its component's default, where that default is code (`heading = t("card.title",
 * locale)`, `cards = [t("a", locale), t("b", locale)]`): the words the instance shows then come from the component's
 * own file. A prop the page sets, in any way, is the page's.
 */
export function defaultExpressionProps(
  schema: readonly Pick<PropField, 'name' | 'default' | 'defaultExpr'>[] | undefined,
  props: Readonly<Record<string, Attr>> | undefined,
): readonly PropExpression[] {
  // A spread may pass any prop: which defaults the instance shows is then not known, and none is read.
  const spread = Object.values(props ?? {}).some((attr) => attr.type === 'spread');
  return (schema ?? []).flatMap((field) => {
    const code = !spread && field.defaultExpr === true && typeof field.default === 'string' ? field.default : '';
    const set = props !== undefined && Object.hasOwn(props, field.name);
    return code.trim() === '' || set ? [] : [{ name: field.name, expression: code }];
  });
}

/**
 * The translations a prop's code reads: the whole value when it is one call (`whole`), else the calls inside it by the
 * call as written (`inside`: a list's items, an object's fields, a call handed to another call).
 */
export interface PropTranslations {
  readonly whole: TranslationText | undefined;
  readonly inside: ReadonlyMap<string, TranslationText>;
}

/** What `expression` reads as translations, or undefined when it reads none. String concatenation and any other code stay code. */
export async function readPropTranslations(
  expression: string,
  resolve: (expression: string) => Promise<TranslationText | undefined>,
): Promise<PropTranslations | undefined> {
  const whole = await resolve(expression);
  if (whole !== undefined) {
    return { whole, inside: new Map() };
  }
  const inside = new Map<string, TranslationText>();
  for (const call of translationCallsIn(expression)) {
    const text = await resolve(call);
    if (text !== undefined) {
      inside.set(call, text);
    }
  }
  return inside.size === 0 ? undefined : { whole: undefined, inside };
}

/** What the field knows about where its words are shown. */
export interface TranslationFieldPlace {
  /** The words come from a component's default: every instance that sets nothing shows them, and so does every other use of the key. */
  readonly shared: boolean;
  /** The words are printed as HTML (`set:html`): what is typed is written so that none of it becomes markup. */
  readonly html: boolean;
}

// How a text's words are shown and written back: as they are, or as the words of an entry that holds inline markup.
interface WordsView {
  readonly shown: string;
  /** How typed words are written; `asTyped` when they are written as they are; undefined when the entry holds markup that is not typed over, and `blocked` names what stood in the way. */
  readonly encode: ((typed: string) => string) | 'asTyped' | undefined;
  readonly blocked: string | undefined;
  readonly markup: boolean;
}

function wordsView(value: string, printed: { readonly html: boolean }): WordsView {
  const reading = readTranslationMarkup(value);
  switch (reading.kind) {
    case 'markup':
      return {
        shown: translationMarkupPlain(reading.markup),
        encode: (typed) => translationMarkupWithPlain(reading.markup, typed),
        blocked: undefined,
        markup: true,
      };
    case 'unsafe':
      return { shown: reading.words, encode: undefined, blocked: reading.tag, markup: true };
    case 'plain':
      // Printed as HTML, only what was typed over is rewritten, escaped: the rest of the entry keeps its bytes.
      return {
        shown: value,
        encode: printed.html ? (typed) => translationMarkupWithPlain(reading.markup, typed) : 'asTyped',
        blocked: undefined,
        markup: false,
      };
    default: {
      const exhaustive: never = reading;
      return exhaustive;
    }
  }
}

/** The words a translation shows on the page, without the markup its entry may hold: what a row or a title reads. */
export function translationPlainWords(text: TranslationText): string {
  return wordsView(shownWords(text), { html: false }).shown;
}

/** What a translation text says as a field: whose words it shows, where they are written, and what typing and Reset do. */
export function translationField(
  text: TranslationText,
  words: Pick<TranslationWords, 'readOnly'>,
  translate: Translator,
  actions: { readonly commit: NonNullable<PropFieldTranslation['onCommit']>; readonly reset: () => void },
  place: TranslationFieldPlace = { shared: false, html: false },
): PropFieldTranslation {
  const language = localeName(text.locale);
  const primary = localeName(text.primary);
  // An entry that holds inline markup (a `<br>`, a styled span) is typed as its words; the markup stays as written.
  // A language without words of its own takes the markup of the words it shows.
  const view = wordsView(text.value, { html: place.html || readTranslationMarkup(text.inherited ?? '').kind !== 'plain' });
  const encode = view.encode;
  const writable = text.write !== undefined && encode !== undefined;
  const state = !writable
    ? view.blocked === undefined
      ? words.readOnly(text)
      : translate('shell.translation.markupReadOnly', { tag: view.blocked, file: text.file })
    : text.state === 'inherited'
      ? translate('shell.translation.inherited', { primary })
      : text.state === 'own'
        ? translate('shell.translation.own', { language })
        : translate('shell.translation.primary', { language });
  const notes = [
    state,
    ...(writable && view.markup ? [translate('shell.translation.markupKept')] : []),
    ...(place.shared ? [translate('shell.translation.shared')] : []),
  ];
  return {
    value: view.shown,
    // An entry of its own that holds no words stands for the primary's where the page shows those in its place.
    placeholder: text.state === 'own' && text.fallback === 'falsy' ? wordsView(text.inherited ?? '', { html: false }).shown : '',
    state: text.state,
    note: notes.join('\n'),
    tip: translate('shell.translation.tip', { key: text.key, file: text.file }),
    onCommit: !writable ? undefined : encode === 'asTyped' ? actions.commit : (typed) => actions.commit(encode(typed)),
    onReset: text.reset === undefined ? undefined : actions.reset,
  };
}

/** A write this panel made to the open file itself: the text it was made against, and the text it left. */
export interface PageWrite {
  readonly from: string;
  readonly to: string;
}

/**
 * The open file's text as it is now, for a write that follows another at once. The app's own copy is a render behind a
 * write just made (a dictionary kept in the page's frontmatter changes the page with every write): while it still shows
 * the text that write was made against, the text the write left is the current one. Any other text the app shows is
 * newer than the write (another edit, an Undo) and is taken as it is.
 */
export function pageSourceNow(shown: string, written: PageWrite | undefined): string {
  return written !== undefined && shown === written.from ? written.to : shown;
}
