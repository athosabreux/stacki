// Italian `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Azioni della lingua',
  'languages.add': 'Aggiungi lingua',
  'languages.add.cancel': 'Annulla',
  'languages.add.none': 'Nessuna lingua corrisponde. Digita un codice come fr o pt-BR.',
  'languages.add.search': 'Cerca lingue o digita un codice',
  'languages.add.taken': '{code} è già una delle lingue del sito.',
  'languages.add.typed': 'Aggiungi «{code}»',
  'languages.added': '{name} aggiunta. Finché non è tradotta, mostra il testo in {primary}.',
  'languages.column.code': 'Codice',
  'languages.column.folder': 'Sottocartella',
  'languages.column.language': 'Lingua',
  'languages.lead': 'Le lingue del tuo sito, da astro.config. Una nuova lingua mostra il testo della lingua principale finché non viene tradotta.',
  'languages.locked.blocked': 'Al momento Stacki non può modificare questo astro.config in sicurezza. Configurazione spiega perché.',
  'languages.locked.code': 'astro.config imposta le lingue con del codice, quindi Stacki le mostra qui ma non le modifica.',
  'languages.locked.paths': 'Alcune lingue sono scritte con un proprio percorso e propri codici, quindi Stacki le mostra qui ma non le modifica.',
  'languages.makePrimary': 'Rendi principale',
  'languages.needsCode': 'Per modificare le lingue serve il permesso di modificare il codice.',
  'languages.none': 'Questo sito non ha ancora lingue in astro.config. Imposta le lingue e la lingua predefinita in Configurazione per renderlo multilingue.',
  'languages.openConfig': 'Apri Configurazione',
  'languages.primaryBodyPrefixed': 'Ogni lingua mantiene la sua cartella. In Stacki il testo non tradotto eredita poi da {name}.',
  'languages.primaryBodyRoot':
    'Le pagine in {name} passano da {folder} alla radice (/), e le pagine in {previous} vanno in {previousFolder}. I vecchi indirizzi potrebbero richiedere reindirizzamenti. In Stacki il testo non tradotto eredita poi da {name}.',
  'languages.primaryConfirm': 'Rendi principale',
  'languages.primaryTitle': 'Rendere {name} la lingua principale?',
  'languages.remove': 'Rimuovi',
  'languages.removeBody':
    'Cambia solo astro.config: {code} esce dalle lingue del sito e le sue pagine sotto {folder} non vengono più generate. Le traduzioni nei dizionari e nel CMS restano e tornano se aggiungi di nuovo la lingua.',
  'languages.removeConfirm': 'Rimuovi lingua',
  'languages.removeTitle': 'Rimuovere {name}?',
  'languages.title': 'Lingue',
  'languages.undo': 'Modifica lingue',
} as const satisfies CatalogOf<MessageKey>;
