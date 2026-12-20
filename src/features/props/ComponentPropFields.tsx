// A component instance's props as its Settings panel lists them, after Webflow's component properties panel
// (propPresentation.ts): under the names and in the sections the component's author gave them, the technical ones
// left out. Each section is a heading that opens and closes it, drawn as the Settings group's is; which are closed
// is remembered per component (propSectionState.ts). A component that names no group is listed as it always was,
// without headings.
//
// The fields themselves are the host's (ElementFields.tsx ElementSchemaFields draws each): this only decides which
// are listed, where, and what they are told about themselves (PropPresentationContext).
import { useMemo, type ReactNode } from 'react';
import { useLocale } from '../../lib/i18n/useTranslate';
import { ChevronRightIcon } from '../../ui/Icons';
import type { ValueChange } from './bindingTypes';
import { isLinkProp } from './propKinds';
import { listedProps, openInPropOf, openInValue, opensInNewTab, propLabel, propSections, UNGROUPED_SECTION, type PropSection } from './propPresentation';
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
}

export function ComponentPropFields({ component, fields, values, setProp, renderField }: ComponentPropFieldsProps) {
  const { locale, translate } = useLocale();
  const sections = useMemo(() => propSections(listedProps(fields, values), locale), [fields, values, locale]);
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
        const target = link !== undefined && isLinkProp(link) ? openInPropOf(link, fields) : undefined;
        const newTab = target === undefined ? undefined : opensInNewTab(target, values[target.name]);
        // A target that holds code is a row of its own (listedProps), where the code can be read.
        if (target === undefined || newTab === undefined) {
          return undefined;
        }
        return { newTab, onChange: (next) => setProp(target.name, openInValue(target, { newTab: next }), true) };
      },
    };
  }, [fields, values, locale, setProp]);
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
