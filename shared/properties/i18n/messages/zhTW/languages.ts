// Traditional Chinese `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': '語言動作',
  'languages.add': '新增語言',
  'languages.add.cancel': '取消',
  'languages.add.none': '沒有相符的語言。請輸入 fr 或 pt-BR 這類代碼。',
  'languages.add.search': '搜尋語言或輸入代碼',
  'languages.add.taken': '{code} 已經是網站的語言。',
  'languages.add.typed': '新增「{code}」',
  'languages.added': '已新增{name}。在翻譯之前，它會顯示{primary}文字。',
  'languages.column.code': '代碼',
  'languages.column.folder': '子資料夾',
  'languages.column.language': '語言',
  'languages.lead': '來自 astro.config 的網站語言。新語言在翻譯之前會顯示主要語言的文字。',
  'languages.locked.blocked': 'Stacki 目前無法安全地變更此 astro.config。原因請見「設定」。',
  'languages.locked.code': 'astro.config 以程式碼設定語言，因此 Stacki 只在這裡顯示，不會變更。',
  'languages.locked.paths': '部分語言使用了自己的路徑和代碼，因此 Stacki 只在這裡顯示，不會變更。',
  'languages.makePrimary': '設為主要語言',
  'languages.needsCode': '變更語言需要編輯程式碼的權限。',
  'languages.none': '此網站的 astro.config 中還沒有語言。在「設定」中設定語言和預設語言，使其成為多語言網站。',
  'languages.openConfig': '開啟設定',
  'languages.primaryBodyPrefixed': '每種語言都保留自己的資料夾。在 Stacki 中，未翻譯的文字之後會繼承自{name}。',
  'languages.primaryBodyRoot':
    '{name}頁面會從 {folder} 移到根目錄 (/)，{previous}頁面會移到 {previousFolder}。舊網址可能需要重新導向。在 Stacki 中，未翻譯的文字之後會繼承自{name}。',
  'languages.primaryConfirm': '設為主要語言',
  'languages.primaryTitle': '要將{name}設為主要語言嗎？',
  'languages.remove': '移除',
  'languages.removeBody': '只有 astro.config 會變更：{code} 不再是網站語言，{folder} 下的頁面將不再建置。字典與 CMS 中的翻譯會保留，重新新增該語言後就會回來。',
  'languages.removeConfirm': '移除語言',
  'languages.removeTitle': '要移除{name}嗎？',
  'languages.title': '語言',
  'languages.undo': '變更語言',
} as const satisfies CatalogOf<MessageKey>;
