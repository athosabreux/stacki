// Polish `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Działania języka',
  'languages.add': 'Dodaj język',
  'languages.add.cancel': 'Anuluj',
  'languages.add.none': 'Żaden język nie pasuje. Wpisz kod, np. fr lub pt-BR.',
  'languages.add.search': 'Szukaj języków lub wpisz kod',
  'languages.add.taken': '{code} jest już jednym z języków witryny.',
  'languages.add.typed': 'Dodaj „{code}”',
  'languages.added': 'Dodano: {name}. Do czasu tłumaczenia pokazuje tekst w języku {primary}.',
  'languages.column.code': 'Kod',
  'languages.column.folder': 'Podfolder',
  'languages.column.language': 'Język',
  'languages.lead': 'Języki Twojej witryny z astro.config. Nowy język pokazuje tekst języka głównego, dopóki nie zostanie przetłumaczony.',
  'languages.locked.blocked': 'Stacki nie może teraz bezpiecznie zmienić tego astro.config. Konfiguracja wyjaśnia dlaczego.',
  'languages.locked.code': 'astro.config ustawia języki kodem, więc Stacki pokazuje je tutaj, ale ich nie zmienia.',
  'languages.locked.paths': 'Niektóre języki mają własną ścieżkę i kody, więc Stacki pokazuje je tutaj, ale ich nie zmienia.',
  'languages.makePrimary': 'Ustaw jako główny',
  'languages.needsCode': 'Zmiana języków wymaga uprawnienia do edycji kodu.',
  'languages.none': 'Ta witryna nie ma jeszcze języków w astro.config. Ustaw jej języki i język domyślny w sekcji Konfiguracja, aby była wielojęzyczna.',
  'languages.openConfig': 'Otwórz Konfigurację',
  'languages.primaryBodyPrefixed': 'Każdy język zachowuje swój folder. W Stacki nieprzetłumaczony tekst dziedziczy potem z języka {name}.',
  'languages.primaryBodyRoot':
    'Strony w języku {name} przenoszą się z {folder} do katalogu głównego (/), a strony w języku {previous} do {previousFolder}. Stare adresy mogą wymagać przekierowań. W Stacki nieprzetłumaczony tekst dziedziczy potem z języka {name}.',
  'languages.primaryConfirm': 'Ustaw jako główny',
  'languages.primaryTitle': 'Ustawić {name} jako język główny?',
  'languages.remove': 'Usuń',
  'languages.removeBody':
    'Zmienia się tylko astro.config: {code} znika z języków witryny, a jego strony w {folder} nie są już budowane. Tłumaczenia w słownikach i w CMS zostają i wrócą, jeśli ponownie dodasz język.',
  'languages.removeConfirm': 'Usuń język',
  'languages.removeTitle': 'Usunąć {name}?',
  'languages.title': 'Języki',
  'languages.undo': 'Zmień języki',
} as const satisfies CatalogOf<MessageKey>;
