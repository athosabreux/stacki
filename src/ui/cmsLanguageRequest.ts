// A request, from outside the CMS panel, for the language its translated fields show: the Languages panel's list of
// texts that still inherit opens a document with the language to translate chosen (Webflow opens an item in the
// locale it was picked in). The CMS feature's language switcher (src/features/cms/RemoteLanguageScope.tsx) takes the
// request once and clears it, so a later document opens as the person left the switcher. Kept below the features,
// which may not import one another.
import { createLiveValue, type LiveValue } from './liveValue';

const requested = createLiveValue<string | undefined>(undefined);

/** The language id (`en`) the next document's translated fields should show, or undefined for no request. */
export const cmsLanguageRequest: LiveValue<string | undefined> = requested;

/** Asks the CMS form to show `language` alone. */
export function requestCmsLanguage(language: string): void {
  requested.set(language);
}
