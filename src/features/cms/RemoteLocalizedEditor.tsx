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
import { editableLanguages, languageTitle, localizedValues, withLocalizedValue } from '../../../shared/properties/cmsLocalized';
import {
  remoteList,
  remoteObject,
  type RemoteLanguage,
  type RemoteLocalizedType,
  type RemoteSchemaField,
  type RemoteValue,
} from '../../../shared/properties/cmsRemoteSchema';
import { useLocale, useTranslate } from '../../lib/i18n/useTranslate';
import { RemoteField } from './RemoteField';
import { DocumentLanguagesContext, ShownLanguageContext } from './RemoteLanguageScope';
import type { RemoteEditContext } from './RemoteValueEditor';
import { isEmptyValue, remoteKey } from './remoteValues';

export function RemoteLocalizedEditor(props: {
  readonly type: RemoteLocalizedType;
  readonly value: RemoteValue | undefined;
  readonly context: RemoteEditContext;
  readonly onChange: (value: RemoteValue | undefined) => void;
}) {
  const { type, value } = props;
  const { locale } = useLocale();
  const chosen = useContext(ShownLanguageContext);
  const languages = editableLanguages(type, value, useContext(DocumentLanguagesContext));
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
              onChange={(next) => props.onChange(withLocalizedValue(type, value, { language: language.id, next: cleared(next) ? undefined : next }, remoteKey))}
            />
            {language.id !== primary.id && isEmptyValue(own) && <Inherited from={primary} value={values.get(primary.id)} />}
          </div>
        );
      })}
    </div>
  );
}

// Whether an editor emptied its language: it says so with no value, with a list that holds nothing, or, where a
// language holds a group of fields, with a group whose every field is empty. Text that is only spaces is text,
// here as in every other field, so typing a space never deletes a translation.
function cleared(next: RemoteValue | undefined): boolean {
  if (next === undefined || remoteList(next)?.length === 0) {
    return true;
  }
  return remoteObject(next) !== undefined && isEmptyValue(next);
}

// One language's editor is a field of its own: named for the language, of the kind one language holds, and held
// to what the schema asks of that language where it asks anything (a group keyed by language may require `de`
// alone). What a schema asks of the plugin's list is asked of the list, and stays on the field above.
function languageField(type: RemoteLocalizedType, language: RemoteLanguage, locale: string): RemoteSchemaField {
  const checks = type.languageChecks?.find((check) => check.language === language.id);
  return {
    name: language.id,
    title: languageTitle(language, locale),
    description: '',
    required: checks?.required ?? false,
    rules: checks?.rules ?? [],
    type: type.of,
  };
}

function Inherited(props: { readonly from: RemoteLanguage; readonly value: RemoteValue | undefined }) {
  const translate = useTranslate();
  const { locale } = useLocale();
  const text = typeof props.value === 'string' ? props.value.trim() : '';
  return (
    <div className="remote-cms-localized-inherits">
      <span>{translate('cmsRemote.localized.inherits', { language: languageTitle(props.from, locale) })}</span>
      {/* The whole text, cut by the line's own width (remoteCms.css), never by a count. */}
      {text !== '' && <span className="remote-cms-localized-inherited">{text}</span>}
    </div>
  );
}

// Why the field shows no editor, in place of one.
function Notice(props: { readonly message: 'cmsRemote.localized.noLanguages' | 'cmsRemote.localized.unknownKind' }) {
  const translate = useTranslate();
  return <div className="remote-cms-locked remote-cms-locked-empty">{translate(props.message)}</div>;
}
