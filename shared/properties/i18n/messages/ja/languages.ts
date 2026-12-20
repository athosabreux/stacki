// Japanese `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': '言語の操作',
  'languages.add': '言語を追加',
  'languages.add.cancel': 'キャンセル',
  'languages.add.none': '一致する言語がありません。fr や pt-BR のようなコードを入力してください。',
  'languages.add.search': '言語を検索、またはコードを入力',
  'languages.add.taken': '{code} はすでにサイトの言語です。',
  'languages.add.typed': '「{code}」を追加',
  'languages.added': '{name}を追加しました。翻訳されるまで{primary}のテキストを表示します。',
  'languages.column.code': 'コード',
  'languages.column.folder': 'サブフォルダー',
  'languages.column.language': '言語',
  'languages.lead': 'astro.config にあるサイトの言語です。新しい言語は、翻訳されるまでメイン言語のテキストを表示します。',
  'languages.locked.blocked': 'Stacki は現在この astro.config を安全に変更できません。理由は設定に表示されます。',
  'languages.locked.code': 'astro.config がコードで言語を設定しているため、Stacki はここに表示しますが変更はしません。',
  'languages.locked.paths': '独自のパスとコードで書かれた言語があるため、Stacki はここに表示しますが変更はしません。',
  'languages.makePrimary': 'メインにする',
  'languages.needsCode': '言語を変更するには、コードを編集する権限が必要です。',
  'languages.none': 'このサイトの astro.config にはまだ言語がありません。多言語にするには、設定で言語とデフォルト言語を指定してください。',
  'languages.openConfig': '設定を開く',
  'languages.primaryBodyPrefixed': '各言語は自分のフォルダーを保ちます。Stacki では、未翻訳のテキストはその後{name}から継承されます。',
  'languages.primaryBodyRoot':
    '{name}のページは {folder} からルート (/) へ、{previous}のページは {previousFolder} へ移ります。古いアドレスにはリダイレクトが必要になる場合があります。Stacki では、未翻訳のテキストはその後{name}から継承されます。',
  'languages.primaryConfirm': 'メインにする',
  'languages.primaryTitle': '{name}をメイン言語にしますか？',
  'languages.remove': '削除',
  'languages.removeBody':
    '変わるのは astro.config だけです。{code} はサイトの言語から外れ、{folder} 以下のページは生成されなくなります。辞書や CMS の翻訳は残り、言語を再び追加すると戻ります。',
  'languages.removeConfirm': '言語を削除',
  'languages.removeTitle': '{name}を削除しますか？',
  'languages.title': '言語',
  'languages.undo': '言語を変更',
} as const satisfies CatalogOf<MessageKey>;
