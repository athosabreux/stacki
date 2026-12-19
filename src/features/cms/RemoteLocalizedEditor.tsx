// A translated field: one editor a language, each under the language's own name
// ("Deutsch", "English") and of the kind one language holds, be it a line of
// text, long text or rich text. The stored list or group is never shown as
// such: there are no rows to add or remove and no language code to type. A
// language with no translation is simply empty; writing in it adds its entry,
// emptying it removes the entry, and every other language is written back as it
// was (cmsLocalized.ts).
//
// The first language is the site's primary one. An empty language after it says
// that it inherits from the primary and shows what it would inherit, as Webflow
// does for a locale that has no override. That line is a reading aid: whether
// the site itself falls back to the primary language is the site's own code.
// A language that has its own value is marked as Webflow marks an override: its
// label takes the accent colour every filled field's label takes (CmsPropField.tsx),
// and one that inherits keeps the plain label of an empty field.
import { useContext } from 'react';
import { languageTitle, localizedLanguages, localizedValues, withLocalizedValue } from '../../../shared/properties/cmsLocalized';
import type { RemoteLanguage, RemoteLocalizedType, RemoteSchemaField, RemoteValue } from '../../../shared/properties/cmsRemoteSchema';
import { useLocale, useTranslate } from '../../lib/i18n/useTranslate';
import { RemoteField } from './RemoteField';
import { ShownLanguageContext } from './RemoteLanguageScope';
import type { RemoteEditContext } from './RemoteValueEditor';
import { isEmptyValue, remoteKey } from './remoteValues';

// How much of the primary language's text the line under an empty language shows.
const INHERITED_CHARS_MAX = 140;

export function RemoteLocalizedEditor(props: {
  readonly type: RemoteLocalizedType;
  readonly value: RemoteValue | undefined;
  readonly context: RemoteEditContext;
  readonly onChange: (value: RemoteValue | undefined) => void;
}) {
  const { type, value } = props;
  const { locale } = useLocale();
  const chosen = useContext(ShownLanguageContext);
  const languages = localizedLanguages(type, value);
  const values = localizedValues(type, value);
  const primary = languages[0];
  // A field that is not written in the chosen language shows all of its own, never nothing.
  const shown = languages.some((language) => language.id === chosen) ? languages.filter((language) => language.id === chosen) : languages;
  const context = { ...props.context, depth: props.context.depth + 1 };
  if (type.unsettled === true) {
    // Nothing says what a language of this field holds, so no editor is offered: a guess would write the wrong kind.
    return <Notice message="cmsRemote.localized.unknownKind" />;
  }
  if (primary === undefined) {
    // No language is known anywhere: neither the site's config nor the value names one, so there is nothing to label.
    return <Notice message="cmsRemote.localized.noLanguages" />;
  }
  return (
    <div className="remote-cms-group remote-cms-localized">
      {shown.map((language) => {
        const own = values.get(language.id);
        return (
          <div key={language.id} className="remote-cms-localized-language" lang={language.id.replace(/_/g, '-')}>
            <RemoteField
              field={languageField(type, language, locale)}
              value={own}
              context={context}
              onChange={(next) =>
                props.onChange(withLocalizedValue(type, value, { language: language.id, next: isEmptyValue(next) ? undefined : next }, remoteKey))
              }
            />
            {language.id !== primary.id && isEmptyValue(own) && <Inherited from={primary} value={values.get(primary.id)} />}
          </div>
        );
      })}
    </div>
  );
}

// One language's editor is a field of its own: named for the language, of the kind one language holds.
function languageField(type: RemoteLocalizedType, language: RemoteLanguage, locale: string): RemoteSchemaField {
  return { name: language.id, title: languageTitle(language, locale), description: '', required: false, rules: [], type: type.of };
}

function Inherited(props: { readonly from: RemoteLanguage; readonly value: RemoteValue | undefined }) {
  const translate = useTranslate();
  const { locale } = useLocale();
  const text = typeof props.value === 'string' ? props.value.trim() : '';
  return (
    <div className="remote-cms-localized-inherits">
      <span>{translate('cmsRemote.localized.inherits', { language: languageTitle(props.from, locale) })}</span>
      {text !== '' && (
        <span className="remote-cms-localized-inherited">{text.length > INHERITED_CHARS_MAX ? `${text.slice(0, INHERITED_CHARS_MAX)}…` : text}</span>
      )}
    </div>
  );
}

// Why the field shows no editor, in place of one.
function Notice(props: { readonly message: 'cmsRemote.localized.noLanguages' | 'cmsRemote.localized.unknownKind' }) {
  const translate = useTranslate();
  return <div className="remote-cms-locked remote-cms-locked-empty">{translate(props.message)}</div>;
}
