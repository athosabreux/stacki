// Simplified Chinese `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': '语言操作',
  'languages.add': '添加语言',
  'languages.add.cancel': '取消',
  'languages.add.none': '没有匹配的语言。请输入 fr 或 pt-BR 这样的代码。',
  'languages.add.search': '搜索语言或输入代码',
  'languages.add.taken': '{code} 已经是网站的语言。',
  'languages.add.typed': '添加“{code}”',
  'languages.added': '已添加{name}。在翻译之前，它显示{primary}文本。',
  'languages.column.code': '代码',
  'languages.column.folder': '子文件夹',
  'languages.column.language': '语言',
  'languages.lead': '来自 astro.config 的网站语言。新语言在翻译之前显示主要语言的文本。',
  'languages.locked.blocked': 'Stacki 目前无法安全地更改此 astro.config。原因见“配置”。',
  'languages.locked.code': 'astro.config 用代码设置语言，因此 Stacki 只在这里显示，不会更改。',
  'languages.locked.paths': '部分语言使用了自己的路径和代码，因此 Stacki 只在这里显示，不会更改。',
  'languages.makePrimary': '设为主要语言',
  'languages.needsCode': '更改语言需要编辑代码的权限。',
  'languages.none': '此网站的 astro.config 中还没有语言。在“配置”中设置语言和默认语言，使其成为多语言网站。',
  'languages.openConfig': '打开配置',
  'languages.primaryBodyPrefixed': '每种语言都保留自己的文件夹。在 Stacki 中，未翻译的文本之后将继承自{name}。',
  'languages.primaryBodyRoot':
    '{name}页面会从 {folder} 移到根目录 (/)，{previous}页面会移到 {previousFolder}。旧地址可能需要重定向。在 Stacki 中，未翻译的文本之后将继承自{name}。',
  'languages.primaryConfirm': '设为主要语言',
  'languages.primaryTitle': '将{name}设为主要语言？',
  'languages.remove': '移除',
  'languages.removeBody': '只有 astro.config 会改变：{code} 不再是网站语言，{folder} 下的页面将不再构建。词典和 CMS 中的翻译会保留，重新添加该语言后会恢复。',
  'languages.removeConfirm': '移除语言',
  'languages.removeTitle': '移除{name}？',
  'languages.title': '语言',
  'languages.undo': '更改语言',
} as const satisfies CatalogOf<MessageKey>;
