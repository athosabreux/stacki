// The sentences translation texts raise on the canvas and in the Settings panel, in the person's language
// (canvasTranslationText.ts TranslationWords). Languages are named as the title bar's switcher names them.
import type { Translator } from '../../lib/i18n/localeContext';
import { localeName } from '../../features/siteLocales/siteLocales';
import type { TranslationWords } from '../model/canvasTranslationText';

export function translationWords(translate: Translator): TranslationWords {
  return {
    place: (text) =>
      text.state === 'inherited'
        ? translate('shell.translation.placeInherited', { key: text.key, language: localeName(text.locale), primary: localeName(text.primary) })
        : `${text.key} · ${localeName(text.locale)}`,
    saved: (path, file) => translate('preview.text.source.saved', { path, file }),
    undo: translate('preview.text.source.undo'),
    sourceChanged: translate('preview.text.sourceChanged'),
    readOnly: (text) => translate('shell.translation.readOnly', { language: localeName(text.locale), file: text.file }),
    settingsInvalid: (reason) => translate('shell.translation.settingsInvalid', { reason }),
  };
}
