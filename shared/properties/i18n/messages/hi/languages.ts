// Hindi `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'भाषा की क्रियाएँ',
  'languages.add': 'भाषा जोड़ें',
  'languages.add.cancel': 'रद्द करें',
  'languages.add.none': 'कोई भाषा मेल नहीं खाती। fr या pt-BR जैसा कोड लिखें।',
  'languages.add.search': 'भाषा खोजें या कोड लिखें',
  'languages.add.taken': '{code} पहले से साइट की भाषाओं में है।',
  'languages.add.typed': '“{code}” जोड़ें',
  'languages.added': '{name} जोड़ी गई। अनुवाद होने तक यह {primary} टेक्स्ट दिखाती है।',
  'languages.column.code': 'कोड',
  'languages.column.folder': 'सबफ़ोल्डर',
  'languages.column.language': 'भाषा',
  'languages.lead': 'आपकी साइट की भाषाएँ, astro.config से। नई भाषा अनुवाद होने तक मुख्य भाषा का टेक्स्ट दिखाती है।',
  'languages.locked.blocked': 'Stacki अभी इस astro.config को सुरक्षित रूप से नहीं बदल सकता। कारण कॉन्फ़िग में है।',
  'languages.locked.code': 'astro.config अपनी भाषाएँ कोड से सेट करता है, इसलिए Stacki उन्हें यहाँ दिखाता है पर बदलता नहीं।',
  'languages.locked.paths': 'कुछ भाषाएँ अपने पाथ और कोड के साथ लिखी हैं, इसलिए Stacki उन्हें यहाँ दिखाता है पर बदलता नहीं।',
  'languages.makePrimary': 'मुख्य बनाएँ',
  'languages.needsCode': 'भाषाएँ बदलने के लिए कोड संपादित करने की अनुमति चाहिए।',
  'languages.none': 'इस साइट की astro.config में अभी कोई भाषा नहीं है। इसे बहुभाषी बनाने के लिए कॉन्फ़िग में इसकी भाषाएँ और डिफ़ॉल्ट भाषा सेट करें।',
  'languages.openConfig': 'कॉन्फ़िग खोलें',
  'languages.primaryBodyPrefixed': 'हर भाषा अपना फ़ोल्डर रखती है। Stacki में बिना अनुवाद का टेक्स्ट फिर {name} से लिया जाता है।',
  'languages.primaryBodyRoot':
    '{name} के पेज {folder} से रूट (/) पर चले जाते हैं, और {previous} के पेज {previousFolder} पर। पुराने पतों के लिए रीडायरेक्ट की ज़रूरत पड़ सकती है। Stacki में बिना अनुवाद का टेक्स्ट फिर {name} से लिया जाता है।',
  'languages.primaryConfirm': 'मुख्य बनाएँ',
  'languages.primaryTitle': '{name} को मुख्य भाषा बनाएँ?',
  'languages.remove': 'हटाएँ',
  'languages.removeBody':
    'सिर्फ़ astro.config बदलता है: {code} साइट की भाषाओं से हट जाती है और {folder} के अंतर्गत इसके पेज अब नहीं बनते। डिक्शनरी और CMS के अनुवाद बने रहते हैं और भाषा दोबारा जोड़ने पर लौट आते हैं।',
  'languages.removeConfirm': 'भाषा हटाएँ',
  'languages.removeTitle': '{name} हटाएँ?',
  'languages.title': 'भाषाएँ',
  'languages.undo': 'भाषाएँ बदलें',
} as const satisfies CatalogOf<MessageKey>;
