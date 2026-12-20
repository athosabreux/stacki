// Russian `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Действия с языком',
  'languages.add': 'Добавить язык',
  'languages.add.cancel': 'Отмена',
  'languages.add.none': 'Подходящих языков нет. Введите код, например fr или pt-BR.',
  'languages.add.search': 'Найдите язык или введите код',
  'languages.add.taken': '{code} уже есть среди языков сайта.',
  'languages.add.typed': 'Добавить «{code}»',
  'languages.added': 'Язык {name} добавлен. Пока он не переведён, показывается текст на языке {primary}.',
  'languages.column.code': 'Код',
  'languages.column.folder': 'Подпапка',
  'languages.column.language': 'Язык',
  'languages.lead': 'Языки вашего сайта из astro.config. Новый язык показывает текст основного языка, пока не будет переведён.',
  'languages.locked.blocked': 'Сейчас Stacki не может безопасно изменить этот astro.config. Причина указана в «Конфигурации».',
  'languages.locked.code': 'astro.config задаёт языки кодом, поэтому Stacki показывает их здесь, но не меняет.',
  'languages.locked.paths': 'Некоторые языки записаны со своим путём и кодами, поэтому Stacki показывает их здесь, но не меняет.',
  'languages.makePrimary': 'Сделать основным',
  'languages.needsCode': 'Чтобы менять языки, нужно разрешение на редактирование кода.',
  'languages.none': 'В astro.config этого сайта пока нет языков. Задайте языки и язык по умолчанию в разделе «Конфигурация», чтобы сделать сайт многоязычным.',
  'languages.openConfig': 'Открыть «Конфигурацию»',
  'languages.primaryBodyPrefixed': 'Каждый язык сохраняет свою папку. В Stacki непереведённый текст затем наследуется от языка {name}.',
  'languages.primaryBodyRoot':
    'Страницы на языке {name} переедут из {folder} в корень (/), а страницы на языке {previous} — в {previousFolder}. Для старых адресов могут понадобиться перенаправления. В Stacki непереведённый текст затем наследуется от языка {name}.',
  'languages.primaryConfirm': 'Сделать основным',
  'languages.primaryTitle': 'Сделать {name} основным языком?',
  'languages.remove': 'Удалить',
  'languages.removeBody':
    'Меняется только astro.config: {code} исключается из языков сайта, и его страницы в {folder} больше не собираются. Переводы в словарях и CMS сохраняются и вернутся, если снова добавить язык.',
  'languages.removeConfirm': 'Удалить язык',
  'languages.removeTitle': 'Удалить {name}?',
  'languages.title': 'Языки',
  'languages.undo': 'Изменить языки',
} as const satisfies CatalogOf<MessageKey>;
