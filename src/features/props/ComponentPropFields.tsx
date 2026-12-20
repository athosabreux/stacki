// A component instance's props as its Settings panel lists them, after Webflow's component properties panel
// (propPresentation.ts): under the names and in the sections the component's author gave them, the technical ones
// left out. Each section is a heading that opens and closes it, drawn as the Settings group's is; which are closed
// is remembered per component (propSectionState.ts). A component that names no group is listed as it always was,
// without headings.
//
// The fields themselves are the host's (ElementFields.tsx ElementSchemaFields draws each): this only decides which
// are listed, where, and what they are told about themselves (PropPresentationContext).
import { useContext, useMemo, type ReactNode } from 'react';
import { useLocale } from '../../lib/i18n/useTranslate';
import { ChevronRightIcon } from '../../ui/Icons';
import type { ValueChange } from './bindingTypes';
import { readLocalizedLink } from './localizedLink';
import { PropFieldExtrasContext } from './propFieldExtras';
import {
  drawnOpenIn,
  openInPropOf,
  listedProps,
  openInValue,
  opensInNewTab,
  plainLinkDrawn,
  propLabel,
  propSections,
  UNGROUPED_SECTION,
  type LinkDrawn,
  type PropSection,
} from './propPresentation';
import { PropPresentationContext, type PropPresentation } from './propPresentationContext';
import type { FieldDefinition, PropValues } from './propRules';
import { useClosedSections } from './propSectionState';
import './componentPropFields.css';

interface ComponentPropFieldsProps {
  /** The component's name, which its sections' open state is remembered by. */
  readonly component: string;
  /** The props that apply to this instance, in the interface's order. */
  readonly fields: readonly FieldDefinition[];
  /** What the instance's tag writes. */
  readonly values: PropValues;
  readonly setProp: (name: string, ...change: Parameters<ValueChange>) => void;
  readonly renderField: (field: FieldDefinition) => ReactNode;
  /** Whether a spread on the tag reaches the prop: its field then shows the spread, and a link no "Open in". */
  readonly spreadReaches?: ((name: string) => boolean) | undefined;
}

export function ComponentPropFields({ component, fields, values, setProp, renderField, spreadReaches }: ComponentPropFieldsProps) {
  const { locale, translate } = useLocale();
  const extras = useContext(PropFieldExtrasContext);
  // A link is drawn as the link field when it is unset or a string, or a helper call the host reads as a page
  // (LocalizedLinkControl.tsx); one a spread reaches, or its target, is left to the fields that show the spread.
  const drawn = useMemo<LinkDrawn>(
    () => (field, value) => {
      if (spreadReaches?.(field.name) === true) {
        return false;
      }
      const localized = extras?.(field.name)?.localizedLink;
      const helper = value?.type === 'expr' && localized?.origin === 'value' && value.value.trim() === localized.expression.trim();
      return plainLinkDrawn(field, value) || (helper && readLocalizedLink(value.value) !== undefined);
    },
    [extras, spreadReaches],
  );
  const sections = useMemo(
    () => propSections(listedProps(fields, values, drawnUnlessSpread(drawn, fields, spreadReaches)), locale),
    [fields, values, locale, drawn, spreadReaches],
  );
  const [closed, toggle] = useClosedSections(component);
  const presentation = useMemo<PropPresentation>(() => {
    const byName = new Map(fields.map((field) => [field.name, field]));
    return {
      labelOf: (name) => {
        const field = byName.get(name);
        return field === undefined ? name : propLabel(field, locale);
      },
      openInOf: (name) => {
        const link = byName.get(name);
        // The same answer listedProps gave: a target not drawn here is a row of its own.
        const target = link === undefined ? undefined : drawnOpenIn(link, fields, values, drawnUnlessSpread(drawn, fields, spreadReaches));
        const newTab = target === undefined ? undefined : opensInNewTab(target, values[target.name]);
        if (target === undefined || newTab === undefined) {
          return undefined;
        }
        return { newTab, onChange: (next) => setProp(target.name, openInValue(target, { newTab: next }), true) };
      },
    };
  }, [fields, values, locale, setProp, drawn, spreadReaches]);
  const headed = sections.some((section) => section.key !== UNGROUPED_SECTION);
  return (
    <PropPresentationContext.Provider value={presentation}>
      <div className="props-instance">
        {sections.map((section) =>
          headed ? (
            <PropSectionView
              key={section.key}
              section={section}
              title={section.title ?? translate('props.groups.other')}
              open={!closed.includes(section.key)}
              onToggle={() => toggle(section.key)}
              renderField={renderField}
            />
          ) : (
            section.fields.map(renderField)
          ),
        )}
      </div>
    </PropPresentationContext.Provider>
  );
}

function PropSectionView(props: {
  readonly section: PropSection;
  readonly title: string;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly renderField: (field: FieldDefinition) => ReactNode;
}) {
  const { section, title, open, onToggle, renderField } = props;
  return (
    <section className="props-section" data-prop-section={section.key} aria-label={title}>
      <div className={`props-group${open ? ' open' : ''}`}>
        <button type="button" className="props-group-head" aria-expanded={open} onClick={onToggle}>
          <span className="props-group-name">{title}</span>
          <ChevronRightIcon size={11} className="props-group-chevron" />
        </button>
      </div>
      {open && section.fields.map(renderField)}
    </section>
  );
}

// A link whose "Open in" prop a spread reaches is not given that prop: the spread's value shows in the prop's own row.
function drawnUnlessSpread(drawn: LinkDrawn, schema: readonly FieldDefinition[], spreadReaches: ((name: string) => boolean) | undefined): LinkDrawn {
  if (spreadReaches === undefined) {
    return drawn;
  }
  return (field, value) => {
    const target = openInPropOf(field, schema);
    return drawn(field, value) && (target === undefined || !spreadReaches(target.name));
  };
}
