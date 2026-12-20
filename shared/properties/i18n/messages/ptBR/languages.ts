// Brazilian Portuguese `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Ações do idioma',
  'languages.add': 'Adicionar idioma',
  'languages.add.cancel': 'Cancelar',
  'languages.add.none': 'Nenhum idioma corresponde. Digite um código como fr ou pt-BR.',
  'languages.add.search': 'Pesquise idiomas ou digite um código',
  'languages.add.taken': '{code} já é um dos idiomas do site.',
  'languages.add.typed': 'Adicionar “{code}”',
  'languages.added': '{name} adicionado. Até ser traduzido, mostra o texto em {primary}.',
  'languages.column.code': 'Código',
  'languages.column.folder': 'Subpasta',
  'languages.column.language': 'Idioma',
  'languages.lead': 'Os idiomas do seu site, do astro.config. Um novo idioma mostra o texto do idioma principal até ser traduzido.',
  'languages.locked.blocked': 'O Stacki não pode alterar este astro.config com segurança agora. A Configuração explica o motivo.',
  'languages.locked.code': 'O astro.config define os idiomas com código, então o Stacki os mostra aqui, mas não os altera.',
  'languages.locked.paths': 'Alguns idiomas estão escritos com caminho e códigos próprios, então o Stacki os mostra aqui, mas não os altera.',
  'languages.makePrimary': 'Tornar principal',
  'languages.needsCode': 'Para alterar idiomas, você precisa de permissão para editar código.',
  'languages.none': 'Este site ainda não tem idiomas no astro.config. Defina os idiomas e o idioma padrão em Configuração para torná-lo multilíngue.',
  'languages.openConfig': 'Abrir Configuração',
  'languages.primaryBodyPrefixed': 'Cada idioma mantém sua pasta. No Stacki, o texto não traduzido passa a herdar de {name}.',
  'languages.primaryBodyRoot':
    'As páginas em {name} passam de {folder} para a raiz (/), e as páginas em {previous} vão para {previousFolder}. Endereços antigos podem precisar de redirecionamentos. No Stacki, o texto não traduzido passa a herdar de {name}.',
  'languages.primaryConfirm': 'Tornar principal',
  'languages.primaryTitle': 'Tornar {name} o idioma principal?',
  'languages.remove': 'Remover',
  'languages.removeBody':
    'Só o astro.config muda: {code} sai dos idiomas do site e as páginas em {folder} deixam de ser geradas. As traduções nos dicionários e no CMS são mantidas e voltam se você adicionar o idioma de novo.',
  'languages.removeConfirm': 'Remover idioma',
  'languages.removeTitle': 'Remover {name}?',
  'languages.title': 'Idiomas',
  'languages.undo': 'Alterar idiomas',
} as const satisfies CatalogOf<MessageKey>;
