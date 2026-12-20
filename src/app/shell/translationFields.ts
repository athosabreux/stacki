// Translation props in the Settings panel: a prop of the selected node whose value is a translation call
// (`heading={t("card.title")}`) is drawn as the text of the language the canvas shows (TranslationField.tsx), and
// what is typed there is written to that language's entry of the site's dictionary. The reading and the write are the
// canvas's own (canvasTranslationText.ts), so the panel and a double click on the canvas always agree.
//
// Three more places hold such calls and are read the same way. A list or an object the prop is set to
// (`segments={[{ value: txt("about.title") }]}`): each call inside is its item's text field, and its row reads as the
// words. A prop the page leaves to its component's default (`heading = t("card.title", locale)`): the call is read in
// the component's own file, and the field says that the words are shared. An element's attribute (`set:html`, `alt`).
//
// The texts are read again whenever what they are read from changes: the open file, the selection, the language the
// canvas shows, and any write beside the page (canvasTextRefresh.ts, which the host's writes, Undo and Redo signal).
import { useEffect, useMemo, useRef, useState } from 'react';
import { translationCallsIn, type TranslationInstance, type TranslationLocales } from '../../editor/translationText';
import { onCanvasTextRefresh, requestCanvasTextRefresh } from '../../features/preview/canvasTextRefresh';
import { handsTextOn } from '../../features/props/propFieldExtras';
import type {
  PropFieldExtra,
  PropFieldExtras,
  PropFieldLocalizedLink,
  PropFieldTranslation,
  PropFieldTranslationOutcome,
} from '../../features/props/propFieldExtras';
import { pageHasHelper, readLocalizedLink, requestLocalizedLinks } from '../../features/props/localizedLink';
import { canvasLocales } from '../../features/siteLocales/canvasLocales';
import type { Translator } from '../../lib/i18n/localeContext';
import { projectRelativePath } from '../../lib/projectPath';
import { useSameValue } from '../../lib/sameValue';
import { useLiveValue } from '../../ui/liveValue';
import type { ShellView } from '../App';
import {
  besideTranslationDocument,
  commitFreshTranslation,
  instancePasses,
  resetFreshTranslation,
  translationSession,
  type TranslationDocument,
  type TranslationWords,
} from '../model/canvasTranslationText';
import {
  defaultExpressionProps,
  expressionProps,
  pageSourceNow,
  readPropTranslations,
  translationField,
  type PageWrite,
  type PropExpression,
  type PropTranslations,
} from '../model/translationFieldModel';
import { boundTextHost } from './desktopCanvasText';
import { translationWords } from './translationWords';

/** What a prop's code reads as translations, and the file that code stands in: the open page, or the component that defaults it. */
interface PropReading {
  readonly expression: string;
  readonly origin: 'page' | 'component';
  readonly translations: PropTranslations;
}

type Texts = ReadonlyMap<string, PropReading>;
const NO_TEXTS: Texts = new Map();

// The link props written as the site's helper call for a page in the request's language (localizedLink.ts), by prop.
type Links = ReadonlyMap<string, PropFieldLocalizedLink>;
const NO_LINKS: Links = new Map();

const sameExpressions = (left: readonly PropExpression[], right: readonly PropExpression[]): boolean => JSON.stringify(left) === JSON.stringify(right);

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
  // The component whose defaults the instance shows where the page sets nothing, and those defaults that are code.
  const component = shown && node?.kind === 'component' && app.selectedComponent?.origin?.kind !== 'package' ? app.selectedComponent : undefined;
  const componentFile = component === undefined ? undefined : (component.file ?? projectRelativePath(app.project.path, component.path, window.avb.platform));
  const defaults = useSameValue(component === undefined ? [] : defaultExpressionProps(app.selectedSchema, props), sameExpressions);
  // The props the component prints as HTML: what is typed there is written so that none of it becomes markup.
  const htmlProps = useSameValue(component?.htmlProps ?? [], (left, right) => left.join('\u0000') === right.join('\u0000'));
  const latest = useRef(app);
  latest.current = app;
  const [texts, setTexts] = useState<Texts>(NO_TEXTS);
  const [links, setLinks] = useState<Links>(NO_LINKS);
  // The complaint last made about `.stacki/i18n.json`, kept for this panel so it is said once.
  const settingsIssue = useRef<string | undefined>(undefined);
  const [refreshes, setRefreshes] = useState(0);
  useEffect(() => onCanvasTextRefresh(() => setRefreshes((count) => (count + 1) % 1_000_000)), []);
  const context = useTranslationContext(latest, translate, path, source, locales);
  // What the selected instance hands its component, as the last reading found it: a write reads the component the same way.
  const passed = useRef<TranslationInstance | undefined>(undefined);
  useEffect(() => {
    let current = true;
    if (context === undefined || expressions.length + defaults.length === 0) {
      setTexts(NO_TEXTS);
      setLinks(NO_LINKS);
      return undefined;
    }
    const read = async (): Promise<void> => {
      const host = boundTextHost(latest.current);
      const translations = { locales: () => context.locales, settingsIssue };
      const found = new Map<string, PropReading>();
      const page = translationSession(context.document, host, translations, context.words);
      // A helper call handed a path and the language this file renders in is a link to a page, whatever the helper is.
      const linked = new Map<string, PropFieldLocalizedLink>(await requestLocalizedLinks(expressions, 'value', page.rendersIn));
      for (const { name, expression } of expressions) {
        const reading = await readPropTranslations(expression, page.resolve);
        if (reading !== undefined) {
          found.set(name, { expression, origin: 'page', translations: reading });
        }
      }
      // A default is the component's code: its calls are bound by the component's own frontmatter.
      const componentSource = componentFile === undefined || defaults.length === 0 ? undefined : await host.readFile(componentFile);
      if (componentFile !== undefined && componentSource !== undefined) {
        // What the instance hands the component decides whether its language prop is the canvas's (translationText.ts).
        const request = new Set<string>();
        for (const { expression } of expressions) {
          if (await page.rendersIn(expression)) {
            request.add(expression);
          }
        }
        const beside = besideTranslationDocument(
          componentFile,
          componentSource,
          host,
          context.words,
          context.document.report,
          instancePasses(props, (expression) => request.has(expression)),
        );
        passed.current = beside.instance;
        const session = translationSession(beside, host, translations, context.words);
        for (const { name, expression } of defaults) {
          const reading = await readPropTranslations(expression, session.resolve);
          if (reading !== undefined) {
            found.set(name, { expression, origin: 'component', translations: reading });
          }
        }
        // A default is read in the component's file, where its language is the component's own name for it.
        // A page picked on the unset link is written on the instance as the same call, when the page can make it: it
        // renders in the language the call names and has the helper itself (localizedLink.ts pageMakesCall).
        for (const [name, link] of await requestLocalizedLinks(defaults, 'default', session.rendersIn)) {
          const call = readLocalizedLink(link.expression);
          const instanceCall = call !== undefined && source !== undefined && pageHasHelper(source, call.helper) && (await page.rendersIn(call.language));
          linked.set(name, { ...link, instanceCall });
        }
      }
      if (current) {
        setTexts(found);
        setLinks(linked);
      }
    };
    // A dictionary that cannot be read leaves the props as the code they are.
    read().catch(() => {
      if (current) {
        setTexts(NO_TEXTS);
        setLinks(NO_LINKS);
      }
    });
    return () => {
      current = false;
    };
  }, [context, expressions, defaults, componentFile, props, refreshes, settingsIssue, source]);
  // Writes go one after another, each reading the files as the one before it left them: a second edit made before
  // the panel has read the first one's result is still written against what is on disk, never against what was shown.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // The last write this panel made to the open file itself, for the write that follows it at once.
  const pageWrite = useRef<PageWrite | undefined>(undefined);
  return useMemo(() => {
    if (context === undefined || texts.size + links.size === 0) {
      return base;
    }
    const failed = (error: unknown): 'refused' => {
      latest.current.showToast(error instanceof Error ? error.message : String(error));
      return 'refused';
    };
    // The file the call stands in as it is at the moment of the write: the open page, or the component read again.
    const fresh = async (expression: string, origin: PropReading['origin']) => {
      const host = boundTextHost(latest.current);
      const shared = { host, translations: { locales: () => context.locales, settingsIssue }, words: context.words, expression };
      if (origin === 'page') {
        const document = freshDocument(context.document, latest.current, {
          last: pageWrite.current,
          remember: (write) => {
            pageWrite.current = write;
          },
        });
        return { ...shared, document };
      }
      const now = componentFile === undefined ? undefined : await host.readFile(componentFile);
      if (componentFile === undefined || now === undefined) {
        throw new Error(context.words.sourceChanged);
      }
      return { ...shared, document: besideTranslationDocument(componentFile, now, host, context.words, context.document.report, passed.current) };
    };
    const queued = (work: () => Promise<void>): Promise<PropFieldTranslationOutcome> => {
      const run = queue.current.then(work).then((): PropFieldTranslationOutcome => 'written', failed);
      queue.current = run;
      return run;
    };
    // `prop` is the prop whose code holds the call; `whole` says the call is that prop's whole value.
    const fieldOf = (reading: PropReading, expression: string, prop: string, part: 'whole' | 'inside'): PropFieldTranslation | undefined => {
      const name = part === 'whole' ? prop : undefined;
      const text = name === undefined ? reading.translations.inside.get(expression) : reading.translations.whole;
      if (text === undefined) {
        return undefined;
      }
      const field = translationField(
        text,
        context.words,
        translate,
        {
          commit: (value) => queued(async () => commitFreshTranslation({ ...(await fresh(expression, reading.origin)), value })),
          reset: () => void queued(async () => resetFreshTranslation(await fresh(expression, reading.origin))),
        },
        { shared: reading.origin === 'component', html: prop === HTML_DIRECTIVE || htmlProps.includes(prop) },
      );
      // An element's `set:html` is its content, and is called that.
      return name === HTML_DIRECTIVE && node?.kind === 'element' ? { ...field, label: translate('props.element.content') } : field;
    };
    // Built once per reading: the same field objects for as long as the texts are the same.
    const built = new Map<string, Pick<PropFieldExtra, 'translation' | 'translations' | 'translationInside'>>();
    for (const [name, reading] of texts) {
      const whole = fieldOf(reading, reading.expression, name, 'whole');
      if (whole !== undefined) {
        built.set(name, { translation: whole });
        continue;
      }
      const inside = new Map<string, PropFieldTranslation>();
      for (const call of reading.translations.inside.keys()) {
        const field = fieldOf(reading, call, name, 'inside');
        if (field !== undefined) {
          inside.set(call, field);
        }
      }
      const within = (code: string): PropFieldTranslation | undefined => translationCallsIn(code).flatMap((call) => inside.get(call) ?? [])[0];
      // A list or an object draws its own rows and fields; any other code that hands a text on shows it under the code.

      built.set(name, {
        translations: { of: (expression) => inside.get(expression.trim()), within },
        translationInside: handsTextOn(reading.expression) ? within(reading.expression) : undefined,
      });
    }
    return (name: string): PropFieldExtra | undefined => {
      const extra = base?.(name);
      const own = built.get(name);
      const localizedLink = links.get(name);
      if (own === undefined && localizedLink === undefined) {
        return extra;
      }
      return { ...extra, ...own, ...(localizedLink === undefined ? {} : { localizedLink }) };
    };
  }, [base, context, componentFile, htmlProps, links, node?.kind, settingsIssue, texts, translate]);
}

const HTML_DIRECTIVE = 'set:html';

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
