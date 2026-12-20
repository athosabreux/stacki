// Dutch `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Acties voor de taal',
  'languages.add': 'Taal toevoegen',
  'languages.add.cancel': 'Annuleren',
  'languages.add.none': 'Geen taal komt overeen. Typ een code zoals fr of pt-BR.',
  'languages.add.search': 'Zoek talen of typ een code',
  'languages.add.taken': '{code} is al een van de talen van de site.',
  'languages.add.typed': '‘{code}’ toevoegen',
  'languages.added': '{name} toegevoegd. Tot de vertaling toont deze taal de tekst in het {primary}.',
  'languages.column.code': 'Code', // same
  'languages.column.folder': 'Submap',
  'languages.column.language': 'Taal',
  'languages.lead': 'De talen van je site, uit astro.config. Een nieuwe taal toont de tekst van de hoofdtaal tot die vertaald is.',
  'languages.locked.blocked': 'Stacki kan deze astro.config nu niet veilig wijzigen. Config legt uit waarom.',
  'languages.locked.code': 'astro.config stelt de talen in met code, dus Stacki toont ze hier maar wijzigt ze niet.',
  'languages.locked.paths': 'Sommige talen zijn geschreven met een eigen pad en eigen codes, dus Stacki toont ze hier maar wijzigt ze niet.',
  'languages.makePrimary': 'Hoofdtaal maken',
  'languages.needsCode': 'Om talen te wijzigen heb je toestemming nodig om code te bewerken.',
  'languages.none': 'Deze site heeft nog geen talen in astro.config. Stel onder Config de talen en de standaardtaal in om hem meertalig te maken.',
  'languages.openConfig': 'Config openen',
  'languages.primaryBodyPrefixed': 'Elke taal houdt haar map. In Stacki erft onvertaalde tekst daarna van {name}.',
  'languages.primaryBodyRoot':
    'Pagina’s in het {name} verhuizen van {folder} naar de hoofdmap (/), en pagina’s in het {previous} naar {previousFolder}. Oude adressen hebben misschien doorverwijzingen nodig. In Stacki erft onvertaalde tekst daarna van {name}.',
  'languages.primaryConfirm': 'Hoofdtaal maken',
  'languages.primaryTitle': '{name} de hoofdtaal maken?',
  'languages.remove': 'Verwijderen',
  'languages.removeBody':
    'Alleen astro.config verandert: {code} verdwijnt uit de talen van de site en de pagina’s onder {folder} worden niet meer gebouwd. Vertalingen in woordenboeken en het CMS blijven bewaard en komen terug als je de taal opnieuw toevoegt.',
  'languages.removeConfirm': 'Taal verwijderen',
  'languages.removeTitle': '{name} verwijderen?',
  'languages.status.cmsCount': 'CMS-velden tellen',
  'languages.status.cmsFailed': 'Het CMS kon niet worden gelezen.',
  'languages.status.cmsLoading': 'CMS-documenten lezen…',
  'languages.status.cmsNone': 'Geen vertaalde CMS-velden gevonden.',
  'languages.status.count': '{translated} vertaald · {inherits} erven · {total} in totaal',
  'languages.status.failed': 'De vertalingen konden niet worden geteld.',
  'languages.status.loading': 'Vertalingen tellen…',
  'languages.status.noTexts': 'Geen vertaalde teksten gevonden in de pagina’s en componenten van de site.',
  'languages.status.refresh': 'Opnieuw tellen',
  'languages.status.title': 'Vertaalstatus',
  'languages.status.usedIn': 'Gebruikt in {files}',
  'languages.title': 'Talen',
  'languages.undo': 'Talen wijzigen',
} as const satisfies CatalogOf<MessageKey>;
