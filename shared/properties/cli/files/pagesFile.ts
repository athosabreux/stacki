// i18n-ignore-file: the CLI and its MCP tools speak to agents and scripts in English; none of this is interface text.
// `.stacki/pages.json`: the order of pages and folders in the Pages panel, and the names a person gave them. The parser is shared/properties/pageOrder.ts;
// the panel writes it (src/features/pages/pageOrderPersistence.ts) as two-space JSON with a final newline.
import { PAGE_ORDER_LIMITS } from '../../pageOrder';
import { arrayOf, field, literal, mapOf, text, type FileSchema } from '../stackiSchema';

export const PAGES_FILE: FileSchema = {
  id: 'pages',
  file: '.stacki/pages.json',
  description: 'The order of pages and folders in the Pages panel (entries not listed sort after the listed ones) and the names given to them.',
  requires: 'panel:pages',
  metadataKind: 'pages',
  fields: {
    version: field(literal(1), 'The file format version.', { required: true }),
    entries: field(
      arrayOf(
        // The parser (pageOrderKey) also refuses an empty, . or .. step and a file entry that does not end in .astro, .md or .mdx; it judges the finished file.
        text(PAGE_ORDER_LIMITS.pathCharsMax, { charsMin: 1, pattern: '^[^\\\\\\u0000-\\u001f]+$' }),
        PAGE_ORDER_LIMITS.entriesMax,
        { unique: true },
      ),
      'Page-relative paths in display order: a page file (blog/index.astro) or a folder with a trailing slash (blog/). Each folder orders only its own children.',
      { required: true, default: 'alphabetical order' },
    ),
    names: field(
      mapOf(
        // The parser (pageNameText) also refuses a name of spaces alone, and reads one with spaces around it trimmed; it judges the finished file.
        text(PAGE_ORDER_LIMITS.nameCharsMax, { charsMin: 1, pattern: '^[^\\u0000-\\u001f\\u007f]+$' }),
        PAGE_ORDER_LIMITS.entriesMax,
        'a page-relative path: a page file (about.astro) or a folder with a trailing slash (blog/)',
        '^[^\\\\\\u0000-\\u001f]+$',
      ),
      'What a page or folder is called in the Pages panel and wherever pages are listed, apart from its file name, address and SEO title.',
      { default: 'a name made from the file name' },
    ),
  },
  empty: { version: 1, entries: [] },
  commands: [],
  parserSources: ['shared/properties/pageOrder.ts'],
};
