// Arabic `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'إجراءات اللغة',
  'languages.add': 'إضافة لغة',
  'languages.add.cancel': 'إلغاء',
  'languages.add.none': 'لا توجد لغة مطابقة. اكتب رمزًا مثل fr أو pt-BR.',
  'languages.add.search': 'ابحث عن لغة أو اكتب رمزًا',
  'languages.add.taken': '{code} من لغات الموقع بالفعل.',
  'languages.add.typed': 'إضافة «{code}»',
  'languages.added': 'أُضيفت {name}. إلى أن تُترجم، تعرض النص باللغة {primary}.',
  'languages.column.code': 'الرمز',
  'languages.column.folder': 'المجلد الفرعي',
  'languages.column.language': 'اللغة',
  'languages.lead': 'لغات موقعك من astro.config. تعرض اللغة الجديدة نص اللغة الأساسية حتى تُترجم.',
  'languages.locked.blocked': 'لا يستطيع Stacki تغيير ملف astro.config هذا بأمان الآن. يوضّح الإعداد السبب.',
  'languages.locked.code': 'يضبط astro.config لغاته بالشيفرة، لذا يعرضها Stacki هنا ولا يغيّرها.',
  'languages.locked.paths': 'بعض اللغات مكتوبة بمسار ورموز خاصة بها، لذا يعرضها Stacki هنا ولا يغيّرها.',
  'languages.makePrimary': 'جعلها أساسية',
  'languages.needsCode': 'يتطلّب تغيير اللغات إذنًا بتحرير الشيفرة.',
  'languages.none': 'لا توجد لغات لهذا الموقع في astro.config بعد. حدّد لغاته ولغته الافتراضية في الإعداد لجعله متعدد اللغات.',
  'languages.openConfig': 'فتح الإعداد',
  'languages.primaryBodyPrefixed': 'تحتفظ كل لغة بمجلدها. في Stacki يرث النص غير المترجم بعد ذلك من {name}.',
  'languages.primaryBodyRoot':
    'تنتقل صفحات {name} من {folder} إلى الجذر (/)، وتنتقل صفحات {previous} إلى {previousFolder}. قد تحتاج العناوين القديمة إلى إعادة توجيه. في Stacki يرث النص غير المترجم بعد ذلك من {name}.',
  'languages.primaryConfirm': 'جعلها أساسية',
  'languages.primaryTitle': 'جعل {name} اللغة الأساسية؟',
  'languages.remove': 'إزالة',
  'languages.removeBody':
    'يتغيّر astro.config فقط: تخرج {code} من لغات الموقع ولا تُبنى صفحاتها ضمن {folder} بعد الآن. تبقى الترجمات في القواميس وفي CMS وتعود إذا أضفت اللغة مجددًا.',
  'languages.removeConfirm': 'إزالة اللغة',
  'languages.removeTitle': 'إزالة {name}؟',
  'languages.title': 'اللغات',
  'languages.undo': 'تغيير اللغات',
} as const satisfies CatalogOf<MessageKey>;
