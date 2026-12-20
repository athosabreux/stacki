// German `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Aktionen für die Sprache',
  'languages.add': 'Sprache hinzufügen',
  'languages.add.cancel': 'Abbrechen',
  'languages.add.none': 'Keine Sprache passt. Gib einen Code wie fr oder pt-BR ein.',
  'languages.add.search': 'Sprache suchen oder Code eingeben',
  'languages.add.taken': '{code} ist bereits eine Sprache der Website.',
  'languages.add.typed': '„{code}“ hinzufügen',
  'languages.added': '{name} hinzugefügt. Bis zur Übersetzung zeigt sie den Text auf {primary}.',
  'languages.column.code': 'Code', // same
  'languages.column.folder': 'Unterordner',
  'languages.column.language': 'Sprache',
  'languages.lead': 'Die Sprachen deiner Website aus der astro.config. Eine neue Sprache zeigt den Text der Primärsprache, bis er übersetzt ist.',
  'languages.locked.blocked': 'Stacki kann diese astro.config gerade nicht sicher ändern. Unter Config steht, warum.',
  'languages.locked.code': 'Die astro.config legt ihre Sprachen per Code fest. Stacki zeigt sie hier, ändert sie aber nicht.',
  'languages.locked.paths': 'Einige Sprachen sind mit eigenem Pfad und eigenen Codes geschrieben. Stacki zeigt sie hier, ändert sie aber nicht.',
  'languages.makePrimary': 'Als Primärsprache festlegen',
  'languages.needsCode': 'Um Sprachen zu ändern, brauchst du die Berechtigung, Code zu bearbeiten.',
  'languages.none':
    'Diese Website hat in der astro.config noch keine Sprachen. Lege unter Config ihre Sprachen und die Standardsprache fest, um sie mehrsprachig zu machen.',
  'languages.openConfig': 'Config öffnen',
  'languages.primaryBodyPrefixed': 'Jede Sprache behält ihren Ordner. In Stacki erbt nicht übersetzter Text danach von {name}.',
  'languages.primaryBodyRoot':
    'Die Seiten auf {name} wandern von {folder} an die Wurzel (/), die Seiten auf {previous} nach {previousFolder}. Für alte Adressen brauchst du eventuell Weiterleitungen. In Stacki erbt nicht übersetzter Text danach von {name}.',
  'languages.primaryConfirm': 'Als Primärsprache festlegen',
  'languages.primaryTitle': '{name} als Primärsprache festlegen?',
  'languages.remove': 'Entfernen',
  'languages.removeBody':
    'Nur die astro.config ändert sich: {code} wird aus den Sprachen der Website entfernt, und ihre Seiten unter {folder} werden nicht mehr gebaut. Übersetzungen in Wörterbüchern und im CMS bleiben erhalten und sind wieder da, wenn du die Sprache erneut hinzufügst.',
  'languages.removeConfirm': 'Sprache entfernen',
  'languages.removeTitle': '{name} entfernen?',
  'languages.status.cmsCount': 'CMS-Felder zählen',
  'languages.status.cmsFailed': 'Das CMS konnte nicht gelesen werden.',
  'languages.status.cmsLoading': 'CMS-Dokumente werden gelesen …',
  'languages.status.cmsNone': 'Keine übersetzten CMS-Felder gefunden.',
  'languages.status.count': '{translated} übersetzt · {inherits} erben · {total} insgesamt',
  'languages.status.failed': 'Die Übersetzungen konnten nicht gezählt werden.',
  'languages.status.loading': 'Übersetzungen werden gezählt …',
  'languages.status.noTexts': 'In den Seiten und Komponenten der Website wurden keine übersetzten Texte gefunden.',
  'languages.status.refresh': 'Neu zählen',
  'languages.status.title': 'Übersetzungsstand',
  'languages.status.usedIn': 'Verwendet in {files}',
  'languages.title': 'Sprachen',
  'languages.undo': 'Sprachen ändern',
} as const satisfies CatalogOf<MessageKey>;
