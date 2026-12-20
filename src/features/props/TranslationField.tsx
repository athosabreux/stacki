// A prop whose value is a translation call (`heading={t("card.title")}`), drawn as the text it reads in the language
// the canvas shows (propFieldExtras.ts PropFieldTranslation), after Webflow's localized fields: the label takes the
// accent where this language has its own words and stays plain where it shows the primary language's. As with every
// overridden field, a click on the accented label offers Reset, here back to inheriting. Whose words the field shows
// and where they are written is the label's tooltip and the "?" beside it; nothing is appended under the field. The
// `{}` button shows the code the prop holds; nothing here changes that code.
//
// The words are written when the field is left or Enter is pressed, not on every key: each write is a change to the
// site's dictionary file and one step of the history.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import AutoTextarea from '../../ui/AutoTextarea';
import { CAPTION_LABEL_FOR } from '../../ui/captionLabel';
import { CodeBraceButton } from '../../ui/CodeBraceButton';
import { GlobeIcon } from '../../ui/Icons';
import PropTip from '../../ui/PropTip';
import { ResetMenu } from '../../ui/ResetLabel';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { Translator } from '../../lib/i18n/localeContext';
import { FieldTypeIcon } from './FieldTypeIcon';
import { noLabelActivation } from './PropFieldLabel';
import type { PropFieldAction, PropFieldTranslation } from './propFieldExtras';
import type { PropState } from './propFieldModel';
import { usePropLabel } from './propPresentationContext';
import './translationField.css';

interface TranslationFieldProps {
  readonly state: Pick<PropState, 'name'>;
  readonly translation: PropFieldTranslation;
  /** Shows the code the prop holds. Undefined where the code is already drawn beside the text (a text inside other code). */
  readonly onShowCode: (() => void) | undefined;
}

interface Pending {
  readonly draft: string;
  readonly value: string;
  readonly commit: PropFieldTranslation['onCommit'];
}

export function TranslationField({ state, translation, onShowCode }: TranslationFieldProps) {
  const translate = useTranslate();
  const { name } = state;
  // The host's own name for the text (an element's content) first, then the label the component gives the prop.
  const propLabel = usePropLabel(name);
  const label = translation.label ?? propLabel;
  const { value, onCommit, onReset } = translation;
  const [draft, setDraft] = useState(value);
  const [menu, setMenu] = useState<{ readonly left: number; readonly top: number } | undefined>(undefined);
  // The words last handed to the host: leaving the field and the field going away must not write the same words twice
  // while the dictionary is still being read again.
  const handed = useRef<string | undefined>(undefined);
  // What the dictionary holds replaces the draft whenever it changes: after a write, an Undo, or another language.
  useEffect(() => {
    setDraft(value);
    handed.current = undefined;
  }, [value]);
  const pending = useRef<Pending>({ draft, value, commit: onCommit });
  pending.current = { draft, value, commit: onCommit };
  const commit = (): void => {
    const now = pending.current;
    if (now.commit !== undefined && now.draft !== now.value && now.draft !== handed.current) {
      const words = now.draft;
      handed.current = words;
      // Words the host refused are forgotten, so the same words can be tried again.
      const forget = (): void => {
        if (handed.current === words) {
          handed.current = undefined;
        }
      };
      now.commit(words).then((outcome) => (outcome === 'refused' ? forget() : undefined), forget);
    }
  };
  // Words still in the field when it goes away (another element is selected) are written, as leaving the field writes them.
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => () => commitRef.current(), []);
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      setDraft(value);
    }
  };
  const resets = translation.state === 'own' && onReset !== undefined;
  const onLabelClick = (event: MouseEvent<HTMLSpanElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    setMenu({ left: box.left, top: box.bottom + 4 });
  };
  return (
    <div className="props-field prop-translation" data-translation-state={translation.state}>
      <label htmlFor={CAPTION_LABEL_FOR} onClick={noLabelActivation} data-prop-name={name}>
        <span
          className={`prop-label${translation.state === 'own' ? ' set' : ''}${resets ? '' : ' prop-translation-fixed'}`}
          data-tooltip={translation.note}
          onClick={resets ? onLabelClick : undefined}
        >
          <FieldTypeIcon type="string" name={name} />
          {label}
        </span>
        <PropTip text={`${translation.note}\n\n${translation.tip}`} />
        {onShowCode !== undefined && <CodeBraceButton label={translate('shell.translation.showCode')} pressed={false} onClick={onShowCode} />}
        {menu !== undefined && onReset !== undefined && (
          <ResetMenu
            position={menu}
            resetLabel={translate('shell.translation.reset')}
            unbindLabel=""
            onReset={() => {
              setMenu(undefined);
              onReset();
            }}
            onClose={() => setMenu(undefined)}
          />
        )}
      </label>
      <AutoTextarea
        value={draft}
        aria-label={label}
        placeholder={translation.placeholder}
        readOnly={onCommit === undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

/**
 * The toggle beside the `{}` button while a translation prop shows its code: the way back to its text, drawn as any
 * host's toggle is (PropFieldLabel.tsx PropFieldExtraAction).
 */
export function translationTextAction(translate: Translator, onShowText: () => void): PropFieldAction {
  return { icon: <GlobeIcon size={12} />, label: translate('shell.translation.showText'), pressed: false, refused: false, onPress: onShowText };
}
