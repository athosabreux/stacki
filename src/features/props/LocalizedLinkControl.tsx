// A link prop whose value is the site's helper call for a page (`buttonHref={localizedPath("/apartments", locale)}`,
// localizedLink.ts), drawn as the link it is: Type "Page", the page by its name. Choosing another page writes that
// page's path into the call and nothing else, so the link stays one that follows the visitor's language; choosing a
// URL, an email or a phone number writes a plain string, as any link does. The `{}` button shows the code.
import { useContext } from 'react';
import { CAPTION_LABEL_FOR } from '../../ui/captionLabel';
import { CodeBraceButton } from '../../ui/CodeBraceButton';
import { ElementLinkIcon } from '../../ui/Icons';
import PropTip from '../../ui/PropTip';
import { fieldTooltip } from '../../editor/propDocumentation';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { Translator } from '../../lib/i18n/localeContext';
import LinkField from './LinkField';
import { readLocalizedLink, withLocalizedPath, type LocalizedLink } from './localizedLink';
import { isLinkProp } from './propKinds';
import type { PropFieldAction, PropFieldExtra } from './propFieldExtras';
import { noLabelActivation, PropFieldMenu, PropFieldPill } from './PropFieldLabel';
import type { PropState } from './propFieldModel';
import { PropPresentationContext } from './propPresentationContext';

/**
 * The helper call a field's value is, when the host read it as one for the request's language and the field is a link
 * a link field can draw. Undefined for every other value, which is drawn as it always was.
 */
export function localizedLinkValue(state: Pick<PropState, 'field' | 'value' | 'linkContext'>, extra: PropFieldExtra | undefined): LocalizedLink | undefined {
  const read = extra?.localizedLink;
  const value = state.value;
  if (read?.origin !== 'value' || value?.type !== 'expr' || state.linkContext === undefined || !isLinkProp(state.field)) {
    return undefined;
  }
  // The host read the code a moment ago: a value changed since is read again before it is drawn as that link.
  return value.value.trim() === read.expression.trim() ? readLocalizedLink(value.value) : undefined;
}

export function LocalizedLinkControl({
  state,
  link,
  onShowCode,
}: {
  readonly state: PropState;
  readonly link: LocalizedLink;
  readonly onShowCode: () => void;
}) {
  const translate = useTranslate();
  const presentation = useContext(PropPresentationContext);
  const { field, value, linkContext, assetContext, onChange } = state;
  if (linkContext === undefined || value?.type !== 'expr') {
    return undefined;
  }
  const code = value.value;
  return (
    <div className="props-field prop-localized-link" data-link-helper={link.helper}>
      <label htmlFor={CAPTION_LABEL_FOR} onClick={noLabelActivation} data-prop-name={field.name}>
        <PropFieldPill state={state} />
        <PropTip text={fieldTooltip(field.doc, state.deprecated, translate)} />
        <CodeBraceButton label={translate('props.field.writeExpression')} pressed={false} onClick={onShowCode} />
        <PropFieldMenu state={state} />
      </label>
      <LinkField
        context={{ ...linkContext, projectPath: assetContext?.projectPath ?? '' }}
        layout={presentation === undefined ? undefined : 'rows'}
        openIn={presentation?.openInOf(field.name)}
        localized={{
          path: link.path,
          onPick: (path) => {
            const next = withLocalizedPath(code, path);
            // A path the call cannot hold as written is not forced into it: the link stays as it is.
            if (next !== undefined && next !== code) {
              onChange({ type: 'expr', value: next }, true);
            }
          },
        }}
        onChange={onChange}
      />
    </div>
  );
}

/** The toggle beside the `{}` button while such a link shows its code: the way back to the link field. */
export function localizedLinkAction(translate: Translator, onShowLink: () => void): PropFieldAction {
  return { icon: <ElementLinkIcon size={12} />, label: translate('props.link.showAsLink'), pressed: false, refused: false, onPress: onShowLink };
}
