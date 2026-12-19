// A translation text as a field of the Settings panel (src/app/shell/translationFields.ts), in the part that needs no
// window: which props of a node can be a translation call at all, and what the field says about one that is.
import type { Attr } from '../../../shared/page/pageNode';
import type { TranslationText } from '../../editor/translationText';
import type { PropFieldTranslation } from '../../features/props/propFieldExtras';
import { localeName } from '../../features/siteLocales/siteLocales';
import type { Translator } from '../../lib/i18n/localeContext';
import type { TranslationWords } from './canvasTranslationText';

/** The props a node sets to an expression, by name: the only ones that can be a translation call. */
export function expressionProps(props: Readonly<Record<string, Attr>> | undefined): readonly { readonly name: string; readonly expression: string }[] {
  return Object.entries(props ?? {}).flatMap(([name, attr]) => (attr.type === 'expr' && attr.value.trim() !== '' ? [{ name, expression: attr.value }] : []));
}

/** What a translation text says as a field: whose words it shows, where they are written, and what typing and Reset do. */
export function translationField(
  text: TranslationText,
  words: Pick<TranslationWords, 'readOnly'>,
  translate: Translator,
  actions: { readonly commit: NonNullable<PropFieldTranslation['onCommit']>; readonly reset: () => void },
): PropFieldTranslation {
  const language = localeName(text.locale);
  const primary = localeName(text.primary);
  const writable = text.write !== undefined;
  const note = !writable
    ? words.readOnly(text)
    : text.state === 'inherited'
      ? translate('shell.translation.inherited', { primary })
      : text.state === 'own'
        ? translate('shell.translation.own', { language })
        : translate('shell.translation.primary', { language });
  return {
    value: text.value,
    // An entry of its own that holds no words stands for the primary's where the page shows those in its place.
    placeholder: text.state === 'own' && text.fallback === 'falsy' ? (text.inherited ?? '') : '',
    state: text.state,
    note,
    tip: translate('shell.translation.tip', { key: text.key, file: text.file }),
    onCommit: writable ? actions.commit : undefined,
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
