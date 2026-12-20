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
  'languages.addBody':
    'Nur die astro.config ändert sich: {code} kommt zu den Sprachen der Website hinzu. Ob es unter {folder} Seiten gibt, entscheiden die Routen deiner Website: Erzeugt getStaticPaths deiner Website die Sprachen aus einer festen Liste, ergänze {code} auch dort. Bis zur Übersetzung zeigt sie den Text auf {primary}.',
  'languages.addConfirm': 'Sprache hinzufügen',
  'languages.addTitle': '{name} hinzufügen?',
  'languages.added': '{name} hinzugefügt. Bis zur Übersetzung zeigt sie den Text auf {primary}.',
  'languages.column.code': 'Code', // same
  'languages.column.folder': 'Unterordner',
  'languages.column.language': 'Sprache',
  'languages.hreflang.check': 'Diese Seite prüfen',
  'languages.hreflang.checking': 'Seite wird gelesen …',
  'languages.hreflang.complete': 'Diese Seite nennt jede Sprache und x-default.',
  'languages.hreflang.copied': 'Kopiert',
  'languages.hreflang.copy': 'Zeilen kopieren',
  'languages.hreflang.copyFailed': 'Kopieren nicht möglich',
  'languages.hreflang.failed': 'Die Seite konnte nicht gelesen werden: {message}',
  'languages.hreflang.found': 'Vorhanden',
  'languages.hreflang.hint':
    'Füge diese Zeilen in den Kopf deines Layouts ein; Stacki ändert dafür keine Dateien der Website. getAbsoluteLocaleUrl braucht site in der astro.config, und Seiten mit übersetzten Slugs brauchen eigene Pfade.',
  'languages.hreflang.lead':
    'Suchmaschinen finden über hreflang-Links im Kopf einer Seite dieselbe Seite in deinen anderen Sprachen. Geprüft wird die Seite, die die Leinwand zeigt.',
  'languages.hreflang.missing': 'Fehlt',
  'languages.hreflang.noPage': 'Starte die Vorschau und öffne eine Seite, um sie zu prüfen.',
  'languages.hreflang.snippet': 'Zeilen für den Kopf des Layouts',
  'languages.hreflang.title': 'hreflang-Links',
  'languages.inUse': '{name} steht in i18n.fallback oder i18n.domains. Ändere das zuerst unter Config, damit die astro.config gültig bleibt.',
  'languages.lead': 'Die Sprachen deiner Website aus der astro.config. Eine neue Sprache zeigt den Text der Primärsprache, bis er übersetzt ist.',
  'languages.locked.blocked': 'Stacki kann diese astro.config gerade nicht sicher ändern. Unter Config steht, warum.',
  'languages.locked.code': 'Die astro.config legt ihre Sprachen per Code fest. Stacki zeigt sie hier, ändert sie aber nicht.',
  'languages.locked.paths': 'Einige Sprachen sind mit eigenem Pfad und eigenen Codes geschrieben. Stacki zeigt sie hier, ändert sie aber nicht.',
  'languages.makePrimary': 'Als Primärsprache festlegen',
  'languages.needsCode': 'Um Sprachen zu ändern, brauchst du die Berechtigung, Code zu bearbeiten.',
  'languages.none':
    'Diese Website hat in der astro.config noch keine Sprachen. Wähle ihre Primärsprache, um sie mehrsprachig zu machen, und füge danach die weiteren hinzu.',
  'languages.openConfig': 'Config öffnen',
  'languages.primaryBodyPrefixed': 'Jede Sprache behält ihren Ordner. In Stacki erbt nicht übersetzter Text danach von {name}.',
  'languages.primaryBodyRoot':
    'Astro liefert dann {name} an der Wurzel (/) aus und {previous} unter {previousFolder}. Keine Seitendatei wird verschoben: Liegen die Seiten deiner Website in einem Ordner pro Sprache, verschiebe sie oder richte Weiterleitungen ein. In Stacki erbt nicht übersetzter Text danach von {name}.',
  'languages.primaryConfirm': 'Als Primärsprache festlegen',
  'languages.primaryTitle': '{name} als Primärsprache festlegen?',
  'languages.remove': 'Entfernen',
  'languages.removeBody':
    'Nur die astro.config ändert sich: {code} wird aus den Sprachen der Website genommen. Gelöscht wird nichts: Übersetzungen in Wörterbüchern und im CMS bleiben, ebenso Seitendateien unter {folder}; die entfernst du selbst, wenn du sie nicht mehr brauchst.',
  'languages.removeConfirm': 'Sprache entfernen',
  'languages.removeTitle': '{name} entfernen?',
  'languages.setUp': 'Primärsprache wählen',
  'languages.setUpBody':
    'Nur die astro.config ändert sich: Ein i18n-Block kommt dazu, mit {code} als einziger Sprache und Primärsprache der Website. Astro liefert sie an der Wurzel (/) aus, keine Adresse ändert sich. Die weiteren Sprachen fügst du danach hier hinzu.',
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
