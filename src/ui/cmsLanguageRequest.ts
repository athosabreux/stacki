// A request, from outside the CMS panel, for the language a document's translated fields show: the Languages panel's
// list of texts that still inherit opens a document with the language to translate chosen (Webflow opens an item in
// the locale it was picked in). The CMS feature's language switcher (src/features/cms/RemoteLanguageScope.tsx) takes
// the request when that document's form opens and clears it, so a later document opens as the person left the
// switcher, and a request for a document that never opened is never applied to another. Kept below the features,
// which may not import one another.
import { createLiveValue, type LiveValue } from './liveValue';

/** The document whose form should open showing one language, and that language's id (`en`). */
export interface CmsLanguageRequest {
  readonly document: string;
  readonly language: string;
}

const requested = createLiveValue<CmsLanguageRequest | undefined>(undefined);

/** The pending request, or undefined. */
export const cmsLanguageRequest: LiveValue<CmsLanguageRequest | undefined> = requested;

/** Asks the form of `document` to show `language` alone when it opens. */
export function requestCmsLanguage(request: CmsLanguageRequest): void {
  requested.set(request);
}
