import { useTranslate, useTranslateRich } from '../../lib/i18n/useTranslate';
import type { MessageKey } from '../../../shared/properties/i18n/messageRef';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Attr } from '../../../shared/page/pageNode';
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import Dropdown from '../../ui/Dropdown';
import SegSwitch from '../../ui/SegSwitch';
import { usePageNaming } from '../../lib/pageNamingStore';
import { localizedPageOptions } from './localizedLink';
import AssetField from '../../ui/AssetField';
import { ElementLinkIcon, FileIcon, PhoneIcon, ElementImageIcon } from '../../ui/Icons';
import LinkPageChooser from './LinkPageChooser';
import type { LinkEntryLoader } from './linkEntries';
import { anchorTargetExists, detectLinkType, type LinkPage, type LinkType, type LinkTypeContext } from './linkType';

// Webflow-style link settings for href props: a Type segmented control
// (URL / Page / Section / Email / Phone / Asset) whose fields all compile
// down to one href string. Plain URL mode stays available for anything
// custom; the value's shape picks the initial type (see linkType.ts).
//
// context: { pages: [{name, route, title}], sectionIds: [string], projectPath }
//
// Two layouts draw the same settings. `tabs` (the default) is the row of type icons over the field. `rows` is the
// component properties panel's, after Webflow's: a "Type" menu, the field under the type's own name ("URL", "Page"),
// and "Open in" where the component has a prop for it (propPresentation.ts openInPropOf).
//
// A link written as the site's helper call (`localizedPath("/about", locale)`, localizedLink.ts) is a Page link:
// `localized` hands over its path, and choosing another page hands the new path back, which the host writes into the
// call. Choosing any other type writes a plain string, as every link does.

const TYPES: ReadonlyArray<{ readonly id: LinkType; readonly title: MessageKey; readonly icon: React.ReactNode }> = [
  { id: 'url', title: 'props.link.type.url', icon: <ElementLinkIcon size={13} /> },
  { id: 'page', title: 'props.link.type.page', icon: <FileIcon size={13} /> },
  { id: 'section', title: 'props.link.type.section', icon: <b style={{ fontSize: 12 }}>#</b> },
  { id: 'email', title: 'props.link.type.email', icon: <b style={{ fontSize: 12 }}>@</b> },
  { id: 'phone', title: 'props.link.type.phone', icon: <PhoneIcon size={13} /> },
  { id: 'asset', title: 'props.link.type.asset', icon: <ElementImageIcon size={13} /> },
];

function parseMailto(text: string) {
  const match = String(text).match(/^mailto:([^?]*)(?:\?(.*))?$/);
  if (!match) {
    return { email: '', subject: '' };
  }
  let subject = '';
  try {
    subject = new URLSearchParams(match[2] || '').get('subject') || '';
  } catch {
    /* malformed query — leave subject empty */
  }
  return { email: match[1] || '', subject };
}

interface LinkContext {
  readonly pages?: readonly LinkPage[];
  readonly sectionIds?: readonly string[];
  /** Resolves a template page's entries (its CMS entries as concrete routes); absent where the host cannot. */
  readonly loadEntries?: LinkEntryLoader | undefined;
  readonly projectPath: string;
}
interface LinkFieldProps {
  readonly value?: Attr | undefined;
  readonly context: LinkContext;
  /** What an unset link falls back to, shown muted in the URL box; "#" when the component says nothing. */
  readonly placeholder?: string | undefined;
  readonly onChange: (value: Attr, immediate?: boolean) => void;
  readonly layout?: 'tabs' | 'rows' | undefined;
  /** Where the link opens, kept by a prop beside it. `newTab` undefined: that prop holds code, and neither side is marked. */
  readonly openIn?: LinkOpenIn | undefined;
  /** The value is a helper call for the page at `path` in the request's language; `onPick` writes another page's path into it. */
  readonly localized?: LocalizedValue | undefined;
  /** The page path an unset link falls back to (its default is such a helper call): the Page type shows it as what is inherited. */
  readonly fallbackPath?: string | undefined;
}
export interface LinkOpenIn {
  readonly newTab: boolean | undefined;
  readonly onChange: (newTab: boolean) => void;
}
interface LocalizedValue {
  readonly path: string;
  readonly onPick: (path: string) => void;
}
function linkTypeContext(context: LinkContext): LinkTypeContext {
  return { routes: (context.pages ?? []).map((page) => page.route), sectionIds: context.sectionIds ?? [] };
}

// One array for "no pages", so the page chooser's effects see the same value on every render.
const NO_PAGES: readonly LinkPage[] = [];

type Commit = (value: string, options?: { readonly immediate: boolean }) => void;
export default function LinkField({ value, context, placeholder, onChange, layout, openIn, localized, fallbackPath }: LinkFieldProps) {
  const translate = useTranslate();
  const text = localized?.path ?? (value?.type === 'string' ? value.value : '');
  assert((context.pages?.length ?? 0) <= LIMITS.scanEntriesMax, 'LinkField: page limit exceeded');
  assert((context.sectionIds?.length ?? 0) <= LIMITS.treeNodesMax, 'LinkField: section limit exceeded');
  // A helper call for a page is a Page link whatever its path; an unset link reads as what its default is.
  const pinnedFor = (now: string): LinkType | undefined => (now === '' && fallbackPath !== undefined ? 'page' : undefined);
  const pinned: LinkType | undefined = localized !== undefined ? 'page' : pinnedFor(text);
  const [type, setType] = useState(() => pinned ?? detectLinkType(text, linkTypeContext(context)));
  // The last value this field wrote or saw. Only a value that differs from it
  // came from outside (undo, another element, the canvas), so only then is the
  // tab re-detected; the user's own typing never moves the tab they picked.
  const lastRef = useRef({ text, pinned });
  useEffect(() => {
    if (text !== lastRef.current.text || pinned !== lastRef.current.pinned) {
      setType(pinned ?? detectLinkType(text, linkTypeContext(context)));
      lastRef.current = { text, pinned };
    }
  }, [text, context, pinned]);
  const commit: Commit = (next, options) => {
    // What is written is a plain string, never the helper call: the field reads it back as what it just wrote.
    lastRef.current = { text: next, pinned: pinnedFor(next) };
    onChange({ type: 'string', value: next }, options?.immediate ?? false);
  };
  const control = (
    <LinkControl
      type={type}
      // The path of a helper call is a page's, not a URL to edit: every other type starts empty and writes a string.
      text={localized !== undefined && type !== 'page' ? '' : text}
      context={context}
      placeholder={placeholder === undefined || placeholder === '' ? '#' : placeholder}
      commit={commit}
      localized={localized}
      fallbackPath={text === '' ? fallbackPath : undefined}
    />
  );
  if (layout !== 'rows') {
    return (
      <>
        <LinkTypes type={type} setType={setType} />
        {control}
      </>
    );
  }
  const typeTitle = TYPES.find((option) => option.id === type)?.title ?? 'props.link.type.url';
  // A message or a call opens no tab.
  const opens = openIn !== undefined && type !== 'email' && type !== 'phone';
  return (
    <div className="link-rows">
      <div className="link-row">
        <span className="link-row-label">{translate('props.link.fieldType')}</span>
        <Dropdown
          ariaLabel={translate('props.link.fieldType')}
          value={type}
          options={TYPES.map((option) => ({ value: option.id, label: translate(option.title), icon: option.icon }))}
          livePreview={false}
          onChange={setType}
        />
      </div>
      <div className="link-row" data-link-type={type}>
        <span className="link-row-label">{translate(typeTitle)}</span>
        <div className="link-row-control">{control}</div>
      </div>
      {opens && (
        <div className="link-row">
          <span className="link-row-label">{translate('props.link.openIn')}</span>
          <SegSwitch
            options={[
              { value: false, label: translate('props.link.thisTab') },
              { value: true, label: translate('props.link.newTab') },
            ]}
            current={openIn.newTab}
            onPick={openIn.onChange}
          />
        </div>
      )}
    </div>
  );
}

function LinkControl({
  type,
  text,
  context,
  placeholder,
  commit,
  localized,
  fallbackPath,
}: {
  readonly type: LinkType;
  readonly text: string;
  readonly context: LinkContext;
  readonly placeholder: string;
  readonly commit: Commit;
  readonly localized: LocalizedValue | undefined;
  readonly fallbackPath: string | undefined;
}) {
  const translate = useTranslate();
  switch (type) {
    case 'url':
      return (
        <input
          value={text}
          aria-label={translate('props.link.type.url')}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(event) => commit(event.target.value)}
        />
      );
    case 'page':
      if (localized !== undefined) {
        return <LocalizedPageChooser path={localized.path} pages={context.pages ?? NO_PAGES} onPick={localized.onPick} />;
      }
      return (
        <LinkPageChooser
          text={text}
          pages={context.pages ?? NO_PAGES}
          loadEntries={context.loadEntries}
          fallbackPath={fallbackPath}
          onPick={(route) => commit(route, { immediate: true })}
        />
      );
    case 'section':
      return <LinkSection text={text} sections={context.sectionIds ?? []} commit={commit} />;
    case 'email':
      return <LinkEmail text={text} commit={commit} />;
    case 'phone':
      return (
        <input
          value={text.startsWith('tel:') ? text.slice(4) : ''}
          placeholder={translate('props.link.examplePhone')}
          spellCheck={false}
          onChange={(event) => commit(`tel:${event.target.value.replace(/\s+/g, '')}`)}
        />
      );
    case 'asset':
      return (
        <AssetField
          value={detectLinkType(text, linkTypeContext(context)) === 'asset' ? text : ''}
          mediaKind="asset"
          projectPath={context.projectPath}
          showModeToggle={false}
          onChange={(value, immediate) => commit(value || '', { immediate: immediate ?? false })}
        />
      );
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

// The Page menu of a helper call: each page once, by its path without the language (localizedLink.ts). A path no page
// answers to (a page since removed) still shows, so the field never claims nothing is chosen.
function LocalizedPageChooser({
  path,
  pages,
  onPick,
}: {
  readonly path: string;
  readonly pages: readonly LinkPage[];
  readonly onPick: (path: string) => void;
}) {
  const translate = useTranslate();
  const naming = usePageNaming();
  const options = localizedPageOptions(pages, translate, naming);
  const listed = options.some((option) => option.value === path) ? options : [{ value: path, label: path, description: path }, ...options];
  return (
    <Dropdown
      ariaLabel={translate('props.link.type.page')}
      value={path}
      placeholder={translate('props.link.choosePage')}
      optionLayout="stacked"
      options={listed.map((option) => ({ ...option, keywords: option.value, icon: <FileIcon size={12} /> }))}
      searchable
      searchPlaceholder={translate('props.link.searchPages')}
      livePreview={false}
      onChange={onPick}
    />
  );
}

function LinkSection({ text, sections, commit }: { readonly text: string; readonly sections: readonly string[]; readonly commit: Commit }) {
  const translate = useTranslate();
  const translateRich = useTranslateRich();
  if (sections.length > 0) {
    return (
      <Dropdown
        value={anchorTargetExists(text, sections) ? text : ''}
        placeholder={translate('props.link.chooseSection')}
        options={sections.map((id) => ({ value: `#${id}`, label: `#${id}` }))}
        onChange={(value) => commit(value, { immediate: true })}
      />
    );
  }
  return <div className="link-note">{translateRich('props.link.noSections', { code: (text) => <code>{text}</code> })}</div>;
}

function LinkEmail({ text, commit }: { readonly text: string; readonly commit: Commit }) {
  const translate = useTranslate();
  const { email, subject } = parseMailto(text);
  return (
    <>
      <input
        value={email}
        placeholder={translate('props.link.exampleEmail')}
        spellCheck={false}
        onChange={(event) => commit(`mailto:${event.target.value.trim()}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`)}
      />
      <input
        value={subject}
        placeholder={translate('props.link.subject')}
        onChange={(event) => commit(`mailto:${email}${event.target.value ? `?subject=${encodeURIComponent(event.target.value)}` : ''}`)}
      />
    </>
  );
}

function LinkTypes({ type, setType }: { readonly type: LinkType; readonly setType: (type: LinkType) => void }) {
  const translate = useTranslate();
  const { rowRef, btnRefs: buttonRefs, indicator } = useLinkIndicator(type);
  return (
    <div className="link-types" ref={rowRef}>
      {indicator && <span className="link-types-indicator" style={indicator} />}
      {TYPES.map((option) => (
        <button
          key={option.id}
          ref={(element) => {
            buttonRefs.current[option.id] = element ?? undefined;
          }}
          type="button"
          className={type === option.id ? 'on' : ''}
          data-tooltip={translate(option.title)}
          onClick={() => setType(option.id)}
        >
          {option.icon}
        </button>
      ))}
    </div>
  );
}

function useLinkIndicator(type: LinkType) {
  // Sliding highlight behind the active type button. Measuring once on mount
  // isn't enough: the Settings pane is display:none while the Style tab is up,
  // so a field that mounts behind it measures a zero-wide chip — invisible,
  // and it would stay that way until the type was changed. Re-measure after
  // every render (the panel re-renders when the tab comes back) and whenever
  // the row itself resizes (panel drag, or gaining a box on reveal).
  const rowRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | undefined>>({});
  const typeRef = useRef(type);
  typeRef.current = type;
  const [indicator, setIndicator] = useState<
    | {
        readonly left: number;
        readonly width: number;
      }
    | undefined
  >(undefined);
  const measure = () => {
    const element = buttonRefs.current[typeRef.current];
    const next = element && element.offsetWidth ? { left: element.offsetLeft, width: element.offsetWidth } : undefined;
    // Same numbers must yield the same object, or measuring on every render
    // would re-render forever.
    setIndicator((previous) => (previous && next && previous.left === next.left && previous.width === next.width ? previous : next));
  };
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    if (!rowRef.current || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const ro = new ResizeObserver(measure);
    ro.observe(rowRef.current);
    return () => ro.disconnect();
  }, []);

  return { rowRef, btnRefs: buttonRefs, indicator };
}
