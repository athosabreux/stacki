// Which language a document's translated fields show (RemoteLocalizedEditor.tsx),
// chosen once for the whole form as Webflow's locale switcher does: every
// language side by side, which is how a form opens, or one language alone, to
// write a whole entry in it. The choice is only what is shown: each field still
// holds every language, and a save writes them all back. A form with no
// translated field has no switcher, and a field that does not know the chosen
// language shows all of its own.
//
// With one language chosen, a translated field's own label is marked the way
// Webflow marks an override: it takes the accent colour of a filled field only
// when that language has a value of its own, and stays plain while the language
// inherits from the primary one (`shownValue`).
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { documentLanguages, languageTitle, localizedLanguages, localizedValues } from '../../../shared/properties/cmsLocalized';
import type { RemoteDocumentField } from '../../../shared/properties/cmsRemote';
import type { RemoteLanguage, RemoteType, RemoteValue } from '../../../shared/properties/cmsRemoteSchema';
import { useLocale, useTranslate } from '../../lib/i18n/useTranslate';
import { cmsLanguageRequest } from '../../ui/cmsLanguageRequest';
import { useLiveValue } from '../../ui/liveValue';
import Dropdown from '../../ui/Dropdown';

/**
 * Every language the document's translated fields are written in: what a field falls back on where the site's
 * config lists no languages (cmsLocalized.ts, `editableLanguages`). Empty outside a document's form.
 */
export const DocumentLanguagesContext = createContext<readonly RemoteLanguage[]>([]);

/** The one language translated fields show, by its code; undefined shows them all. */
export const ShownLanguageContext = createContext<string | undefined>(undefined);

/**
 * What of a field's value the form shows now: of a translated field the chosen language's value, while one
 * language is chosen and the field is written in it; otherwise the field's whole value.
 */
export function useShownValue(type: RemoteType, value: RemoteValue | undefined): RemoteValue | undefined {
  const chosen = useContext(ShownLanguageContext);
  if (type.kind !== 'localized' || chosen === undefined) {
    return value;
  }
  return localizedLanguages(type, value).some((language) => language.id === chosen) ? localizedValues(type, value).get(chosen) : value;
}

// No language code is empty, so this value of the switcher can never name one.
const ALL_LANGUAGES = '';

export function RemoteLanguageScope(props: {
  readonly fields: readonly RemoteDocumentField[];
  /** The document's id, so a language asked for from outside is applied to that document only. */
  readonly document?: string | undefined;
  readonly children: ReactNode;
}) {
  const translate = useTranslate();
  const { locale } = useLocale();
  const [chosen, setChosen] = useState(ALL_LANGUAGES);
  // A language asked for from outside (Settings > Languages, a text to translate) is taken once, then forgotten.
  const requested = useLiveValue(cmsLanguageRequest);
  const document = props.document;
  useEffect(() => {
    if (requested !== undefined && document !== undefined && requested.document === document) {
      setChosen(requested.language);
      cmsLanguageRequest.set(undefined);
    }
  }, [requested, document]);
  const languages = documentLanguages(props.fields);
  if (languages.length === 0) {
    return props.children;
  }
  // A language chosen on one document stays chosen on the next that has it.
  const shown = languages.some((language) => language.id === chosen) ? chosen : ALL_LANGUAGES;
  return (
    <DocumentLanguagesContext.Provider value={languages}>
      <ShownLanguageContext.Provider value={shown === ALL_LANGUAGES ? undefined : shown}>
        <div className="remote-cms-language">
          <Dropdown
            value={shown}
            ariaLabel={translate('cmsRemote.localized.language')}
            // Choosing is a click: hovering a language must not switch the form.
            livePreview={false}
            options={[
              { value: ALL_LANGUAGES, label: translate('cmsRemote.localized.allLanguages') },
              ...languages.map((language) => ({ value: language.id, label: languageTitle(language, locale) })),
            ]}
            onChange={setChosen}
          />
        </div>
        {props.children}
      </ShownLanguageContext.Provider>
    </DocumentLanguagesContext.Provider>
  );
}
