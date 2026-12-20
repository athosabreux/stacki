// French `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Actions de la langue',
  'languages.add': 'Ajouter une langue',
  'languages.add.cancel': 'Annuler',
  'languages.add.none': 'Aucune langue ne correspond. Saisissez un code comme fr ou pt-BR.',
  'languages.add.search': 'Rechercher une langue ou saisir un code',
  'languages.add.taken': '{code} fait déjà partie des langues du site.',
  'languages.add.typed': 'Ajouter « {code} »',
  'languages.added': '{name} ajoutée. Tant qu’elle n’est pas traduite, elle affiche le texte en {primary}.',
  'languages.column.code': 'Code', // same
  'languages.column.folder': 'Sous-dossier',
  'languages.column.language': 'Langue',
  'languages.lead': 'Les langues de votre site, depuis astro.config. Une nouvelle langue affiche le texte de la langue principale jusqu’à sa traduction.',
  'languages.locked.blocked': 'Stacki ne peut pas modifier cet astro.config sans risque pour le moment. Configuration indique pourquoi.',
  'languages.locked.code': 'astro.config définit ses langues par du code : Stacki les affiche ici mais ne les modifie pas.',
  'languages.locked.paths': 'Certaines langues sont écrites avec leur propre chemin et leurs codes : Stacki les affiche ici mais ne les modifie pas.',
  'languages.makePrimary': 'Définir comme principale',
  'languages.needsCode': 'Modifier les langues nécessite l’autorisation de modifier le code.',
  'languages.none':
    'Ce site n’a pas encore de langues dans astro.config. Définissez ses langues et sa langue par défaut dans Configuration pour le rendre multilingue.',
  'languages.openConfig': 'Ouvrir Configuration',
  'languages.primaryBodyPrefixed': 'Chaque langue garde son dossier. Dans Stacki, le texte non traduit hérite ensuite de {name}.',
  'languages.primaryBodyRoot':
    'Les pages en {name} passent de {folder} à la racine (/), et les pages en {previous} vont dans {previousFolder}. Les anciennes adresses peuvent nécessiter des redirections. Dans Stacki, le texte non traduit hérite ensuite de {name}.',
  'languages.primaryConfirm': 'Définir comme principale',
  'languages.primaryTitle': 'Faire de {name} la langue principale ?',
  'languages.remove': 'Supprimer',
  'languages.removeBody':
    'Seul astro.config change : {code} quitte les langues du site et ses pages sous {folder} ne sont plus générées. Les traductions des dictionnaires et du CMS sont conservées et reviennent si vous rajoutez la langue.',
  'languages.removeConfirm': 'Supprimer la langue',
  'languages.removeTitle': 'Supprimer {name} ?',
  'languages.status.cmsCount': 'Compter les champs du CMS',
  'languages.status.cmsFailed': 'Impossible de lire le CMS.',
  'languages.status.cmsLoading': 'Lecture des documents du CMS…',
  'languages.status.cmsNone': 'Aucun champ traduit trouvé dans le CMS.',
  'languages.status.count': '{translated} traduits · {inherits} hérités · {total} au total',
  'languages.status.failed': 'Impossible de compter les traductions.',
  'languages.status.loading': 'Comptage des traductions…',
  'languages.status.noTexts': 'Aucun texte traduit trouvé dans les pages et composants du site.',
  'languages.status.refresh': 'Recompter',
  'languages.status.title': 'État des traductions',
  'languages.status.usedIn': 'Utilisé dans {files}',
  'languages.title': 'Langues',
  'languages.undo': 'Modifier les langues',
} as const satisfies CatalogOf<MessageKey>;
