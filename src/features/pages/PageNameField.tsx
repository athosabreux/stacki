// The Name of a page or folder, as Webflow has it: what it is called in the Pages panel and wherever pages are
// listed, apart from its file, its address and the title it sends to search engines. Typing one saves it to
// `.stacki/pages.json` and touches no page file; emptying the field (or typing the default back) takes the name
// away, and the page is called after its file again. The field shows the name in use and, emptied, the default one.
import { useEffect, useId, useState } from 'react';
import { pageNameText } from '../../../shared/properties/pageOrder';
import { useTranslate } from '../../lib/i18n/useTranslate';
import './pageSettings.css';

/** What a Name field needs of its host: the name given, the one used without it, and how to save a change. */
export interface PageNameHost {
  /** The name a person gave; undefined while it is called by its default. */
  readonly custom: string | undefined;
  /** What it is called without a name of its own, made from its file or folder. */
  readonly fallback: string;
  /** Why the name cannot be changed now (the names are still being read, or another save is under way). */
  readonly disabled: boolean;
  /** Gives the name, or takes it away (`undefined`). Answers whether the file now holds it. */
  readonly save: (name: string | undefined) => Promise<boolean>;
}

/**
 * What a field's text asks for: a name to give, or none (empty, only spaces, or the default itself). A tab or another
 * control character pasted into the field is read as the space it looks like, so pasted text is never taken for "no name".
 */
export function pageNameChoice(text: string, fallback: string): string | undefined {
  const name = pageNameText(text.replace(/[\u0000-\u001f\u007f]+/g, ' '));
  return name === fallback ? undefined : name;
}

/** Whether the text asks for another name than the one given now. */
export function pageNameChanged(text: string, host: Pick<PageNameHost, 'custom' | 'fallback'>): boolean {
  return pageNameChoice(text, host.fallback) !== host.custom;
}

/** The field as Page settings shows it: committed by Enter or by leaving it, like the URL name beneath. */
export function PageNameField({ host, disabled }: { readonly host: PageNameHost; readonly disabled: boolean }) {
  const shown = host.custom ?? host.fallback;
  const [text, setText] = useState(shown);
  // A name saved, refused or changed elsewhere is what the field shows next.
  useEffect(() => setText(shown), [shown]);
  const commit = (): void => {
    if (pageNameChanged(text, host)) {
      // A name that could not be saved is not shown as if it were; the Pages panel says why it failed.
      void host.save(pageNameChoice(text, host.fallback)).then((saved) => {
        if (!saved) {
          setText(shown);
        }
      });
    } else {
      setText(shown);
    }
  };
  return <PageNameInput className="props-field" value={text} fallback={host.fallback} disabled={disabled || host.disabled} change={setText} commit={commit} />;
}

/** The labelled input and its helper line, for a host that commits the text itself (a dialog with its own Apply). */
export function PageNameInput(props: {
  /** The row's class: the dialog's own field row, so the Name sits like the fields around it. */
  readonly className: string;
  readonly value: string;
  readonly fallback: string;
  readonly disabled: boolean;
  readonly change: (text: string) => void;
  /** Enter or leaving the field; absent where the dialog's own button commits. */
  readonly commit?: () => void;
}) {
  const translate = useTranslate();
  const id = useId();
  const { commit } = props;
  return (
    <div className={props.className}>
      <label htmlFor={id}>{translate('pages.name.label')}</label>
      <input
        id={id}
        value={props.value}
        placeholder={props.fallback}
        disabled={props.disabled}
        aria-describedby={`${id}-help`}
        onChange={(event) => props.change(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && commit !== undefined) {
            event.preventDefault();
            commit();
          }
        }}
      />
      <div id={`${id}-help`} className="page-name-help">
        {translate('pages.name.help')}
      </div>
    </div>
  );
}
