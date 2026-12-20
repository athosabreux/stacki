// Spanish `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Acciones del idioma',
  'languages.add': 'Añadir idioma',
  'languages.add.cancel': 'Cancelar',
  'languages.add.none': 'Ningún idioma coincide. Escribe un código como fr o pt-BR.',
  'languages.add.search': 'Busca idiomas o escribe un código',
  'languages.add.taken': '{code} ya es uno de los idiomas del sitio.',
  'languages.add.typed': 'Añadir «{code}»',
  'languages.added': '{name} añadido. Hasta que se traduzca, muestra el texto en {primary}.',
  'languages.column.code': 'Código',
  'languages.column.folder': 'Subcarpeta',
  'languages.column.language': 'Idioma',
  'languages.lead': 'Los idiomas de tu sitio, desde astro.config. Un idioma nuevo muestra el texto del idioma principal hasta que se traduce.',
  'languages.locked.blocked': 'Stacki no puede cambiar este astro.config con seguridad ahora mismo. Configuración explica por qué.',
  'languages.locked.code': 'astro.config define sus idiomas con código, así que Stacki los muestra aquí pero no los cambia.',
  'languages.locked.paths': 'Algunos idiomas están escritos con su propia ruta y códigos, así que Stacki los muestra aquí pero no los cambia.',
  'languages.makePrimary': 'Hacer principal',
  'languages.needsCode': 'Para cambiar idiomas necesitas permiso para editar código.',
  'languages.none': 'Este sitio aún no tiene idiomas en astro.config. Define sus idiomas y el idioma predeterminado en Configuración para hacerlo multilingüe.',
  'languages.openConfig': 'Abrir Configuración',
  'languages.primaryBodyPrefixed': 'Cada idioma conserva su carpeta. En Stacki, el texto sin traducir hereda entonces de {name}.',
  'languages.primaryBodyRoot':
    'Las páginas en {name} pasan de {folder} a la raíz (/), y las páginas en {previous} pasan a {previousFolder}. Puede que las direcciones antiguas necesiten redirecciones. En Stacki, el texto sin traducir hereda entonces de {name}.',
  'languages.primaryConfirm': 'Hacer principal',
  'languages.primaryTitle': '¿Hacer de {name} el idioma principal?',
  'languages.remove': 'Quitar',
  'languages.removeBody':
    'Solo cambia astro.config: {code} deja de ser un idioma del sitio y sus páginas bajo {folder} ya no se generan. Las traducciones en diccionarios y en el CMS se conservan y vuelven si añades el idioma de nuevo.',
  'languages.removeConfirm': 'Quitar idioma',
  'languages.removeTitle': '¿Quitar {name}?',
  'languages.title': 'Idiomas',
  'languages.undo': 'Cambiar idiomas',
} as const satisfies CatalogOf<MessageKey>;
