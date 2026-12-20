// Korean `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': '언어 작업',
  'languages.add': '언어 추가',
  'languages.add.cancel': '취소',
  'languages.add.none': '일치하는 언어가 없습니다. fr이나 pt-BR 같은 코드를 입력하세요.',
  'languages.add.search': '언어를 검색하거나 코드 입력',
  'languages.add.taken': '{code}은(는) 이미 사이트의 언어입니다.',
  'languages.add.typed': '“{code}” 추가',
  'languages.added': '{name}을(를) 추가했습니다. 번역될 때까지 {primary} 텍스트를 보여 줍니다.',
  'languages.column.code': '코드',
  'languages.column.folder': '하위 폴더',
  'languages.column.language': '언어',
  'languages.lead': 'astro.config에 있는 사이트의 언어입니다. 새 언어는 번역될 때까지 기본 언어의 텍스트를 보여 줍니다.',
  'languages.locked.blocked': '지금은 Stacki가 이 astro.config를 안전하게 변경할 수 없습니다. 이유는 구성에 나와 있습니다.',
  'languages.locked.code': 'astro.config가 코드로 언어를 설정하므로 Stacki는 여기에 표시만 하고 변경하지 않습니다.',
  'languages.locked.paths': '일부 언어가 자체 경로와 코드로 작성되어 있어 Stacki는 여기에 표시만 하고 변경하지 않습니다.',
  'languages.makePrimary': '기본 언어로 지정',
  'languages.needsCode': '언어를 변경하려면 코드 편집 권한이 필요합니다.',
  'languages.none': '이 사이트의 astro.config에는 아직 언어가 없습니다. 다국어로 만들려면 구성에서 언어와 기본 언어를 설정하세요.',
  'languages.openConfig': '구성 열기',
  'languages.primaryBodyPrefixed': '모든 언어가 자기 폴더를 유지합니다. Stacki에서는 이후 번역되지 않은 텍스트가 {name}에서 상속됩니다.',
  'languages.primaryBodyRoot':
    '{name} 페이지는 {folder}에서 루트(/)로, {previous} 페이지는 {previousFolder}(으)로 옮겨집니다. 이전 주소에는 리디렉션이 필요할 수 있습니다. Stacki에서는 이후 번역되지 않은 텍스트가 {name}에서 상속됩니다.',
  'languages.primaryConfirm': '기본 언어로 지정',
  'languages.primaryTitle': '{name}을(를) 기본 언어로 지정할까요?',
  'languages.remove': '제거',
  'languages.removeBody':
    'astro.config만 바뀝니다. {code}은(는) 사이트 언어에서 빠지고 {folder} 아래의 페이지는 더 이상 빌드되지 않습니다. 사전과 CMS의 번역은 유지되며 언어를 다시 추가하면 돌아옵니다.',
  'languages.removeConfirm': '언어 제거',
  'languages.removeTitle': '{name}을(를) 제거할까요?',
  'languages.title': '언어',
  'languages.undo': '언어 변경',
} as const satisfies CatalogOf<MessageKey>;
