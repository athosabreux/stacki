// Translation props in the Settings panel: a prop of the selected node whose value is a translation call
// (`heading={t("card.title")}`) is drawn as the text of the language the canvas shows (TranslationField.tsx), and
// what is typed there is written to that language's entry of the site's dictionary. The reading and the write are the
// canvas's own (canvasTranslationText.ts), so the panel and a double click on the canvas always agree.
//
// The texts are read again whenever what they are read from changes: the open file, the selection, the language the
// canvas shows, and any write beside the page (canvasTextRefresh.ts, which the host's writes, Undo and Redo signal).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TranslationLocales, TranslationText } from '../../editor/translationText';
import { onCanvasTextRefresh, requestCanvasTextRefresh } from '../../features/preview/canvasTextRefresh';
import type { PropFieldExtra, PropFieldExtras, PropFieldTranslationOutcome } from '../../features/props/propFieldExtras';
import { canvasLocales } from '../../features/siteLocales/canvasLocales';
import type { Translator } from '../../lib/i18n/localeContext';
import { projectRelativePath } from '../../lib/projectPath';
import { useSameValue } from '../../lib/sameValue';
import { useLiveValue } from '../../ui/liveValue';
import type { ShellView } from '../App';
import {
  commitFreshTranslation,
  resetFreshTranslation,
  translationSession,
  type TranslationDocument,
  type TranslationWords,
} from '../model/canvasTranslationText';
import { expressionProps, pageSourceNow, translationField, type PageWrite } from '../model/translationFieldModel';
import { boundTextHost } from './desktopCanvasText';
import { translationWords } from './translationWords';

type Texts = ReadonlyMap<string, TranslationText>;
const NO_TEXTS: Texts = new Map();

const sameExpressions = (left: ReturnType<typeof expressionProps>, right: ReturnType<typeof expressionProps>): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

/** Asks for the canvas's texts to be read again when the canvas shows another language: they are that language's words. */
export function useCanvasLocaleRefresh(): void {
  useEffect(() => canvasLocales.subscribe(() => requestCanvasTextRefresh()), []);
}

/**
 * The Settings panel's field extras with the selected node's translation props added. `shown` is false while the panel
 * shows another node than the selection (a component canvas frame, a loop item's block), whose props are not the page's.
 */
export function useTranslationFields(
  app: ShellView,
  options: { readonly base: PropFieldExtras | undefined; readonly translate: Translator; readonly shown: boolean },
): PropFieldExtras | undefined {
  const { base, translate, shown } = options;
  const locales = useLiveValue(canvasLocales);
  const state = app.pageState;
  const path = app.openEditableFile?.path;
  const source = state?.editable === true && state.parsedFrom === state.source && path !== undefined && path.endsWith('.astro') ? state.source : undefined;
  const node = app.selectedNode;
  const props = shown && node !== undefined && (node.kind === 'component' || node.kind === 'element') ? node.props : undefined;
  // Rebuilt with the node on every render; the same props keep the same list, so the texts are not read again for it.
  const expressions = useSameValue(expressionProps(props), sameExpressions);
  const latest = useRef(app);
  latest.current = app;
  const [texts, setTexts] = useState<Texts>(NO_TEXTS);
  // The complaint last made about `.stacki/i18n.json`, kept for this panel so it is said once.
  const settingsIssue = useRef<string | undefined>(undefined);
  const [refreshes, setRefreshes] = useState(0);
  useEffect(() => onCanvasTextRefresh(() => setRefreshes((count) => (count + 1) % 1_000_000)), []);
  const context = useTranslationContext(latest, translate, path, source, locales);
  useEffect(() => {
    let current = true;
    if (context === undefined || expressions.length === 0) {
      setTexts(NO_TEXTS);
      return undefined;
    }
    const read = async (): Promise<void> => {
      const session = translationSession(context.document, boundTextHost(latest.current), { locales: () => context.locales, settingsIssue }, context.words);
      const found = new Map<string, TranslationText>();
      for (const { name, expression } of expressions) {
        const text = await session.resolve(expression);
        if (text !== undefined) {
          found.set(name, text);
        }
      }
      if (current) {
        setTexts(found);
      }
    };
    // A dictionary that cannot be read leaves the props as the code they are.
    read().catch(() => {
      if (current) {
        setTexts(NO_TEXTS);
      }
    });
    return () => {
      current = false;
    };
  }, [context, expressions, refreshes, settingsIssue]);
  // Writes go one after another, each reading the files as the one before it left them: a second edit made before
  // the panel has read the first one's result is still written against what is on disk, never against what was shown.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // The last write this panel made to the open file itself, for the write that follows it at once.
  const pageWrite = useRef<PageWrite | undefined>(undefined);
  return useMemo(() => {
    if (context === undefined || texts.size === 0) {
      return base;
    }
    const failed = (error: unknown): 'refused' => {
      latest.current.showToast(error instanceof Error ? error.message : String(error));
      return 'refused';
    };
    const fresh = (expression: string) => ({
      document: freshDocument(context.document, latest.current, {
        last: pageWrite.current,
        remember: (write) => {
          pageWrite.current = write;
        },
      }),
      host: boundTextHost(latest.current),
      translations: { locales: () => context.locales, settingsIssue },
      words: context.words,
      expression,
    });
    const queued = (work: () => Promise<void>): Promise<PropFieldTranslationOutcome> => {
      const run = queue.current.then(work).then((): PropFieldTranslationOutcome => 'written', failed);
      queue.current = run;
      return run;
    };
    return (name: string): PropFieldExtra | undefined => {
      const extra = base?.(name);
      const text = texts.get(name);
      const expression = expressions.find((entry) => entry.name === name)?.expression;
      if (text === undefined || expression === undefined) {
        return extra;
      }
      const translation = translationField(text, context.words, translate, {
        commit: (value) => queued(() => commitFreshTranslation({ ...fresh(expression), value })),
        reset: () => void queued(() => resetFreshTranslation(fresh(expression))),
      });
      return { ...extra, translation };
    };
  }, [base, context, expressions, settingsIssue, texts, translate]);
}

// The open file as it is now, and its writes remembered: a dictionary kept in the page itself changes the page's
// source with every write, and the app's own copy is a render behind the write just made (pageSourceNow).
function freshDocument(
  document: TranslationDocument,
  app: ShellView,
  written: { readonly last: PageWrite | undefined; readonly remember: (write: PageWrite) => void },
): TranslationDocument {
  const state = app.pageState;
  const shown = state?.editable === true && state.parsedFrom === state.source ? state.source : document.source;
  const source = pageSourceNow(shown, written.last);
  return {
    ...document,
    source,
    apply: async (next, position) => {
      await document.apply(next, position);
      written.remember({ from: source, to: next });
    },
  };
}

interface TranslationContext {
  readonly document: TranslationDocument;
  readonly locales: TranslationLocales;
  readonly words: TranslationWords;
}

// What the texts are read from, the same object for as long as none of it changes.
function useTranslationContext(
  latest: { readonly current: ShellView },
  translate: Translator,
  path: string | undefined,
  source: string | undefined,
  locales: TranslationLocales | undefined,
): TranslationContext | undefined {
  return useMemo(() => {
    if (path === undefined || source === undefined || locales === undefined) {
      return undefined;
    }
    const app = latest.current;
    return {
      document: {
        file: projectRelativePath(app.project.path, path, window.avb.platform),
        source,
        apply: (next, position) => latest.current.changeCodeSource(next, position),
        report: (message) => latest.current.showToast(message),
      },
      locales,
      words: translationWords(translate),
    };
  }, [latest, translate, path, source, locales]);
}
