// English `languages` strings (Settings > Languages, src/features/siteLocales/LanguagesPanel.tsx): the source of truth for
// every key beginning `languages.` (docs/i18n.md). Alphabetical. Language codes, folders, astro.config and hreflang are never
// translated.
import type { CatalogOf } from '../../../../core/i18n/catalog';

export const messages = {
  'languages.actions': 'Language actions',
  'languages.add': 'Add language',
  'languages.add.cancel': 'Cancel',
  'languages.add.none': 'No language matches. Type a code such as fr or pt-BR.',
  'languages.add.search': 'Search languages or type a code',
  'languages.add.taken': '{code} is already one of the site’s languages.',
  'languages.add.typed': 'Add “{code}”',
  'languages.added': '{name} added. Until it is translated, it shows the {primary} text.',
  'languages.column.code': 'Code',
  'languages.column.folder': 'Subfolder',
  'languages.column.language': 'Language',
  'languages.hreflang.check': 'Check this page',
  'languages.hreflang.checking': 'Reading the page…',
  'languages.hreflang.complete': 'This page names every language and x-default.',
  'languages.hreflang.copied': 'Copied',
  'languages.hreflang.copy': 'Copy lines',
  'languages.hreflang.copyFailed': 'Couldn’t copy',
  'languages.hreflang.failed': 'Couldn’t read the page: {message}',
  'languages.hreflang.found': 'Found',
  'languages.hreflang.hint':
    'Add these lines to the head of your layout; Stacki doesn’t change site files for this. getAbsoluteLocaleUrl needs site set in astro.config, and pages with translated slugs need their own paths.',
  'languages.hreflang.lead':
    'Search engines use hreflang links in a page’s head to find the same page in your other languages. This checks the page the canvas shows.',
  'languages.hreflang.missing': 'Missing',
  'languages.hreflang.noPage': 'Start the preview and open a page to check it.',
  'languages.hreflang.snippet': 'Lines for the layout’s head',
  'languages.hreflang.title': 'hreflang links',
  'languages.inUse': '{name} is named in i18n.fallback or i18n.domains. Change those under Config first, so astro.config stays valid.',
  'languages.lead': 'Your site’s languages, from astro.config. A new language shows the primary language’s text until it is translated.',
  'languages.locked.blocked': 'Stacki can’t change this astro.config safely right now. Config says why.',
  'languages.locked.code': 'astro.config sets its languages with code, so Stacki shows them here but won’t change them.',
  'languages.locked.paths': 'Some languages are written with their own path and codes, so Stacki shows them here but won’t change them.',
  'languages.makePrimary': 'Make primary',
  'languages.needsCode': 'Changing languages needs permission to edit code.',
  'languages.none': 'This site has no languages in astro.config yet. Set its languages and default language under Config to make it multilingual.',
  'languages.openConfig': 'Open Config',
  'languages.primaryBodyPrefixed': 'Every language keeps its folder. In Stacki, untranslated text then inherits from {name}.',
  'languages.primaryBodyRoot':
    'Astro then serves {name} at the root (/) and {previous} under {previousFolder}. No page file is moved: if your site keeps one folder of pages per language, move them or add redirects yourself. In Stacki, untranslated text then inherits from {name}.',
  'languages.primaryConfirm': 'Make primary',
  'languages.primaryTitle': 'Make {name} the primary language?',
  'languages.remove': 'Remove',
  'languages.removeBody':
    'Only astro.config changes: {code} is taken out of the site’s languages. Nothing is deleted: translations in dictionaries and the CMS stay, and so do any page files under {folder}, which you remove yourself if you no longer want them.',
  'languages.removeConfirm': 'Remove language',
  'languages.removeTitle': 'Remove {name}?',
  'languages.status.cmsCount': 'Count CMS fields',
  'languages.status.cmsFailed': 'Couldn’t read the CMS.',
  'languages.status.cmsLoading': 'Reading CMS documents…',
  'languages.status.cmsNone': 'No translated CMS fields found.',
  'languages.status.count': '{translated} translated · {inherits} inherit · {total} in all',
  'languages.status.failed': 'Couldn’t count the translations.',
  'languages.status.loading': 'Counting translations…',
  'languages.status.noTexts': 'No translated texts found in the site’s pages and components.',
  'languages.status.refresh': 'Count again',
  'languages.status.title': 'Translation status',
  'languages.status.usedIn': 'Used in {files}',
  'languages.title': 'Languages',
  'languages.undo': 'Change languages',
} as const satisfies CatalogOf<`languages.${string}`>;

export type MessageKey = keyof typeof messages;
