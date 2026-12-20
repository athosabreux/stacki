import { cleanError } from '../../lib/cleanError';
import { useTranslate, useTranslateDescribed } from '../../lib/i18n/useTranslate';
import { DescribedError, problemOf } from '../../../shared/properties/describedError';
import { useId, useRef, useState } from 'react';
import Popup from '../../ui/Popup';
import { ErrorToast } from '../../ui/ErrorToast';
import { reportErrorToast } from '../../ui/errorNotices';
import { parsePageRename, type PageRename } from '../../../shared/properties/pageRename';
import { pageRenameConflicts, type RenameInventory } from '../../../shared/properties/pageRenameConflicts';
import { err, ok, type Result } from '../../../shared/core/result';
import { pageExtension } from './pageTree';
import type { Described, Translator } from '../../../shared/properties/i18n/messageRef';
import { stripPageExtension } from '../../lib/pageName';
import { PageNameInput, pageNameChanged, pageNameChoice, type PageNameHost } from './PageNameField';

export interface RenamePageDialogProps {
  readonly item: Pick<PageRename, 'kind' | 'from'>;
  readonly inventory: RenameInventory;
  readonly save: (change: PageRename) => Promise<void>;
  /** The Name of the page or folder, a field above its URL name; absent where the host keeps no names. */
  readonly naming?: PageNameHost | undefined;
  readonly close: () => void;
}
type SaveState = { readonly kind: 'idle' } | { readonly kind: 'saving' } | { readonly kind: 'error'; readonly problem: Described };

export function RenamePageDialog(props: RenamePageDialogProps) {
  const translate = useTranslate();
  const title = translate(props.item.kind === 'page' ? 'pages.rename.page' : 'pages.rename.folder');
  const model = useRenameDialog(props, translate);
  return (
    <Popup className="modal" label={title} onClose={props.close} dismissible={!model.busy}>
      {({ close }) => (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void model.submit();
          }}
        >
          <div className="modal-header">{title}</div>
          <RenameFields model={model} />
          <div className="modal-footer">
            <button type="button" disabled={model.busy} onClick={close}>
              {translate('ui.cancel')}
            </button>
            <button type="submit" className="primary" disabled={!model.canApply}>
              {model.busy ? translate('pages.rename.applying') : translate('ui.apply')}
            </button>
          </div>
        </form>
      )}
    </Popup>
  );
}
function RenameFields({ model }: { readonly model: ReturnType<typeof useRenameDialog> }) {
  const translate = useTranslate();
  const id = useId();
  return (
    <div className="modal-body">
      {model.naming !== undefined && (
        <PageNameInput
          className="page-name-row"
          value={model.label}
          fallback={model.naming.fallback}
          disabled={model.busy || model.naming.disabled}
          change={model.changeLabel}
        />
      )}
      <label htmlFor={id}>{translate('pages.rename.urlName')}</label>
      <input
        id={id}
        autoFocus
        maxLength={200}
        value={model.name}
        disabled={model.busy}
        spellCheck={false}
        aria-invalid={model.error !== ''}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => model.change(event.target.value)}
      />
      <ErrorToast message={model.failure} />
    </div>
  );
}
function useRenameDialog({ item, inventory, save, naming, close }: RenamePageDialogProps, translate: Translator) {
  const base = item.from.split('/').at(-1) ?? '';
  const [name, setName] = useState(item.kind === 'page' ? stripPageExtension(base) : base);
  const [label, setLabel] = useState(naming === undefined ? '' : (naming.custom ?? naming.fallback));
  const translateDescribed = useTranslateDescribed();
  const [state, setState] = useState<SaveState>({ kind: 'idle' });
  const pending = useRef(false);
  const parsed = renameCandidate(item, name, translate);
  const valid = parsed.ok ? pageRenameConflicts(parsed.value, inventory) : parsed;
  const error = !valid.ok ? translateDescribed(valid.error) : state.kind === 'error' ? translateDescribed(state.problem) : '';
  const failure = state.kind === 'error' ? translateDescribed(state.problem) : undefined;
  const busy = state.kind === 'saving';
  // The two fields are two changes: the URL name moves files, the Name is only what the panel calls it.
  const moves = valid.ok && parsed.ok && parsed.value.to !== item.from;
  const renames = naming !== undefined && !naming.disabled && pageNameChanged(label, naming);
  // A URL name left as it was is not judged: only the Name is being changed.
  const urlStands = parsed.ok && parsed.value.to === item.from;
  const canApply = !busy && (moves || (renames && urlStands));
  const submit = async () => {
    if (pending.current || !canApply || !parsed.ok) {
      // Enter on a refused name: the field already wears the error look, so the reason arrives once as a toast.
      if (!pending.current && error !== '') {
        reportErrorToast(error);
      }
      return;
    }
    pending.current = true;
    setState({ kind: 'saving' });
    try {
      // The Name is saved first, under the path the folder still has: the move then takes the name along with the files.
      const named = renames && naming !== undefined ? await naming.save(pageNameChoice(label, naming.fallback)) : true;
      if (!named) {
        // The names file could not be written; the Pages panel says why, and the dialog stays for another try.
        setState({ kind: 'idle' });
        return;
      }
      if (moves) {
        await save(parsed.value);
      }
      close();
    } catch (problem: unknown) {
      // A refusal that names a catalog sentence shows in the language on screen; anything else shows as received.
      setState({ kind: 'error', problem: problem instanceof DescribedError ? problem.problem : { message: cleanError(problem) } });
    } finally {
      pending.current = false;
    }
  };
  const change = (value: string) => {
    setName(value);
    setState({ kind: 'idle' });
  };
  const changeLabel = (value: string) => {
    setLabel(value);
    setState({ kind: 'idle' });
  };
  return { name, change, label, changeLabel, naming, error, failure, busy, canApply, submit };
}
function renameCandidate(item: Pick<PageRename, 'kind' | 'from'>, name: string, translate: Translator): Result<PageRename> {
  const clean = name.trim();
  if (!clean || clean.includes('/') || clean.includes('\\')) {
    return err({ code: 'name', message: translate('pages.rename.separators') });
  }
  const directory = item.from.slice(0, item.from.lastIndexOf('/') + 1);
  const extension = item.kind === 'page' ? pageExtension(item.from) : '';
  const base = item.kind === 'page' ? stripPageExtension(clean) : clean;
  try {
    return ok(parsePageRename({ ...item, to: directory + base + extension }));
  } catch (problem: unknown) {
    const refusal = problem instanceof DescribedError ? problemOf(problem) : { message: cleanError(problem) };
    return err({ code: 'name', message: refusal.message, messageRef: refusal.messageRef });
  }
}
