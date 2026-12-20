# Editing data-bound text on the canvas

Text a page prints from data (`<p>{aiCallout1.body}</p>`) is edited on the canvas by double-clicking it.
The words are written back to the string literal they come from, in whichever file holds it, and the
canvas says so while it happens. This page is the contract; losing any line of it is a regression.

## History (why this page exists)

| Version | What worked |
|---|---|
| 0.1.93 (`fc7b3e10`) | Only a bare name bound to a top-level `const x = "text"` in the page's frontmatter, or a string literal inside the braces. |
| later 0.1.x | Text a component prop sets to a **literal** (`heading="Words"`); CMS entries read by `getEntry` with literal collection and id. |
| this feature | Member paths (`aiCallout1.body`), imported project modules, JSON files, props bound to a path, loop items. |
| 1.4.8 | Data a call hands back: a YAML file a module parses (`export const home = parse(raw) as HomeData` over `import raw from "./home.yaml?raw"`), `Object.freeze(...)`, and project functions followed into their returns with their parameters bound to the arguments (`section({ heading: "…" })`). Before, every one of these was refused as "comes from a function call". |

A path with a dot in it was never edited on the canvas before. It was not a regression of a working feature,
it was the case the first release never covered (`canvasTextBinding.ts` reads a bare identifier only).

## Behaviour

| Source of the words | Edited where |
|---|---|
| A top-level `const` object or array literal in the page's frontmatter (`const card = { body: "…" }`) | The page itself, one history step |
| `import { aiCallout1 } from '@lib/homepage/content'` (named, aliased, default, `export { a as b }`, `export { a } from`, `as const`, `satisfies`) | That module, one history step |
| A `.json` file imported as data | That JSON file |
| A prop the page binds (`<Card body={aiCallout1.body} />`) printed by the component as `{body}` | The source the binding leads to |
| `{card.title}` over `cards.map(...)` where `cards` is a literal list (nested loops too) | The item's own literal; one canvas target per item |
| `<Card heading={feature.text} />` inside `features.map(...)`, the component printing `{heading}` | The item's own literal, wherever the list lives (page, module, JSON, YAML); one canvas target per copy (`canvasPropText.ts`, `loopedEdits`) |
| `{post.data.title}` or `<Card heading={post.data.title} />` over `posts.map(...)` where `const posts = await getCollection('blog')` (optionally `.filter` / `.sort` / `.slice` / `.reverse`, or a filter argument) | That entry's own field through the content write channel, one history step; one target per entry, found by its words (`canvasCollectionText.ts`) |
| A content-collection entry read by `getEntry` | The entry (unchanged, `canvasTextContent.ts`) |
| A YAML file a module parses: `parse(raw)` / `YAML.parse(raw)` / `Y.parse(raw)` (package `yaml`) or `load(raw)` (`js-yaml`), one argument, where `raw` is `import raw from "./x.yaml?raw"`; or `import data from "./x.yaml"` | That YAML file, one scalar (`boundTextYaml.ts`) |
| `Object.freeze(x)`, `Object.seal(x)`, `Object.preventExtensions(x)`, `structuredClone(x)` | Whatever `x` leads to |
| A call to a function the project writes (declaration, `const f = (…) => …`, `function` expression; imported or re-exported too) | The literal its return leads to, each parameter standing for the call's argument (`o`, or `{ heading, body: text }` destructured) |

### Shapes, before and after 1.4.8

| Shape | Before | Now |
|---|---|---|
| `const x = { heading: "…" }` (`as const`, `satisfies`, parentheses) | edited | edited |
| `{ ...base, heading: "…" }` (key written after the spread) | edited | edited |
| `export const home = parse(raw) as HomeData` over a `.yaml?raw` import (the reported case) | refused: call | edited in the YAML file |
| `import data from "./x.yaml"` | refused: unsupported | edited in the YAML file |
| `section({ heading: "…" })`, `section` returns its argument or `{ ...o }` | refused: call | edited |
| `copy("…")`, `copy = (text) => text` | refused: call | edited |
| `section(group({ ...base, title: "…" }))`, `Object.freeze({…})` | refused: call | edited |
| `const { a } = await getPage("home")` (guards decided by literal arguments) | edited | edited |
| A function from a package (`defineContent({…})`), a global (`make()`) | refused: call | refused: call, naming the function and line |
| A method (`words.join(" ")`), a tagged template (`` html`…` ``), `await fetch(…)` | refused: call | refused: call, naming it and the line |
| `parse(raw, options)` (a second argument may change the reading) | refused: call | refused: call |
| `t("key")` where `t` reads `messages[key]` | refused: call | refused: computed, at the line of `messages[key]`; on a site in several languages it is a translation text (below) |
| A function that joins its argument (`text + "!"`) | refused: call | refused: concatenation, in the function's file and line |
| An argument that is a `let` | refused: call | refused: mutable |
| A YAML block scalar (`|`, `>`) or a scalar folded over lines | — | refused: multiline |
| A YAML alias (`*base`), a tag (`!!str`), a merge key (`<<`) | — | refused: computed |

### Loops over data and collections (1.4.23)

A loop's copies share one source line, so each copy needs its own identity on the canvas. When the loop reads its list as written
(`features.map(...)`, no filter, sort or slice) and nothing between the loop and the text (a condition, an expression) can leave a
copy out, **copy N is item N**: the target carries `copy: { path, index, of }`, and the frame matches the click by the copy's
position among the outermost elements carrying `path` (`inCopy`, `frameTextMatch.ts`), never by its words. Two cards titled
"Global" are therefore two editable texts, and typing in copy 3 writes item 3's string only. If the page draws another number of
copies than the editor counted, the frame falls back to the words.

Each field of each copy is traced on its own and refused on its own: a computed item (`lorem.replace(...)`, reason `call`), a joined
or templated one, or a literal that **other copies also print** (`text: lorem` for several items: reason `shared`, "a shared value
that other items use too") is read-only with its reason, while the headings of the same loop stay editable. A const only one item
points at is that item's own text.

Where the position is not trustworthy (a filter, sort or slice on the list, a condition inside the loop, a collection loop) the
canvas finds a copy by its words, keyed by its item (`~2`, nested `~1~0`; a collection entry `~c3`). Every item is then followed,
the text is offered only when **all** items lead to a plain string and no two print the same words; otherwise it stays one refused
text naming the first reason (a list fetched at run time is `call`, a joined or computed item `concatenation` / `computed`,
repeated words `duplicate`, a loop head the walk cannot read `loop`) and nothing is written.

A collection loop is followed only when the list is a top-level `const` read straight from `getCollection('literal')`
(imported from `astro:content`). A `map` that builds new objects, a second source, a `let`, or a computed collection name is not
followed. A collection the host marks read only (a remote loader) or whose ids are guesses is never written. The write re-reads
the entry and refuses unless its field still holds the words the canvas traced; Undo and Redo are the same guarded write
the other way round, recorded as one history command. Studio follows and writes the page's own frontmatter data only (its server
check, `printedLiterals`, lists each loop item's literal so a role with the text permission may write exactly what the canvas
offers); it has no collection host.

### Translation texts (fork)

On a site built in several languages (astro.config `i18n`), a translation call is a text of the canvas in the language the
canvas shows: `{t("nav.home")}`, a frontmatter const set to one (`const title = t("page.title")` printed as `{title}`), and
a prop fed by one (`<Card heading={t("card.title")} />`). The words are written to that language's entry of the site's
dictionary. Webflow Localization is the model: the primary language is the source; another language shows the primary's
words until it has its own, typing there adds its entry, and the Settings panel's "Reset to inherited" removes it.

| Dictionary | Read and written |
|---|---|
| Keyed by key: `{ "nav.home": { de: "Start", en: "Home" } }` | The language's string in the key's entry; a missing language is added after the entry's last one |
| Keyed by language: `{ en: { "nav.home": "Home" }, de: { … } }` (each part written out, a const, or an import) | The key's string in the language's part; a missing key is added after the part's last one |
| One file per language (`en.json`, `locales/de/common.json`, a path with a hole such as `import.meta.glob('./locales/*.json')`) | That language's file; JSON entries are added (nested groups too) and the file stays valid JSON; a YAML scalar is rewritten, never added |

A call counts when its first argument is a string literal (a template without holes too), any second argument is the
language the file renders in, and its name is bound in the frontmatter to an import or to a call's result
(`const t = useTranslations(lang)`). The language is the request's own: `Astro.currentLocale`, `Astro.params.*`, a
helper handed the request (`getLocaleFromUrl(Astro.url)`), or an alias of one of these (`requestNames`,
translationText.ts). A name read from `Astro.props` counts on the open page (its props are its route's); in a
component read for an instance it counts only when the instance leaves the prop out and its default is the request's
(`locale = getLocaleFromUrl(Astro.url)`), or hands on a value that is the request's in the page (`locale={locale}`).
An instance that fixes it (`locale="en"`), hands anything else or has a spread keeps the call as code. A call handed
a name (`normalize(lang)`), a literal (`t("a", "en")`), an import, a loop's variable and a name the file calls are not, and the call stays code; so
do joined strings (`t("a") + " " + t("b")`) and templates with holes. The function that binding names is read, never run, with the
functions it calls: only the objects and data files it reads can be the dictionary, the ones it reads into
(`ui[lang][key]`) before the ones it only names, and each is recognised by the site's language codes alone. An object
the function never mentions is not a dictionary (`icon('home')` beside `labels = { home: { en, de } }` stays code), and
two objects it reads that both hold the key are not chosen between. `.stacki/i18n.json` (`{ "functions": ["t"],
"dictionary": "src/i18n/{locale}.json", "fallback": true }`) names any of the three where the reading is not enough.

| Case | What happens |
|---|---|
| A language without an entry | Shows the primary's words (`inherited`); typing adds the entry after the object's last one, with the file's indentation, quotes, comma and line endings; a comment beside the last entry stays with it |
| `en: ""` | The language's own, empty entry. Where the site falls back with `\|\|` (or the settings say `"fallback": true`) the page shows the primary's words in its place: they are the field's placeholder and what the canvas finds. With `??`, or no fallback that is known, the page shows nothing there |
| Reset | Removes the entry's own line, its comma, the comment beside it and a note directly above it, never a neighbour's. Comment lines above an entry are a group heading, and stay, when a blank line or the opening brace stands above them or one of them draws a rule (three or more of `─ - = * #`); in doubt the comment stays. Offered only where the function reads the dictionary twice with a fallback between (`ui[lang][key] \|\| ui[defaultLang][key]`, `entry[locale] ?? entry.de`) or the settings say `"fallback": true`, and never for the primary language: in a typed dictionary a missing entry would otherwise break the site. A fallback between anything else (`lang ?? defaultLang`) does not count |
| `{ en, de: en }` (one object under two names) | Shown as inherited, never written: the write would change the other language |
| One language nests its keys, another writes them flat | Found under either spelling; a new entry is written as the target language writes its own where each file keeps to one spelling |
| A JSON file with a byte order mark | The mark is kept; entries are added and removed as in any JSON file |

The same two guards as any bound text hold, and a third: a file that changed since it was read is not written, the typed
words replace only a literal's bytes, and an added or removed entry is written only when the result parses as cleanly as
the file did (JSON must still be JSON). A language the editor cannot add an entry for (the dictionary has no part for it, a
YAML file, an alias) is refused by name (`blocked.missing`). A dynamic key, an entry that is not one plain string, a spread
that may supply the entry, and a call a page prints inside a loop stay code, as before. The Settings panel reads the text again at the
moment of each write and makes its writes one after another, so two quick edits never meet a stale reading.

#### Calls inside lists, component defaults, HTML (fork)

| Where the call stands | Settings panel | Canvas |
|---|---|---|
| An item or an item's field of a list or object the page sets (`segments={[{ type: "text", value: txt("a") }]}`) | The row reads as the words (an image row as the alt text a call gives, else the file its code names); the field is the translation field (`listItemTranslations.ts`, `PropFieldTranslations`) | One text per item where the component prints it by place (`{cards[0]}`, `set:html={cards[1].title}`) or in a loop over the list as written (`segments.map((s) => <div>{s.value}</div>)`, through conditions); in a loop, items printing the same words are left out (`PropItemSite`, `itemEdits`) |
| A component's default the instance leaves alone (`heading = t("a", locale)`, `cards = [t("a", locale), …]`) | Read in the component's own file (`defaultExpressionProps`, `besideTranslationDocument`); the tooltip adds "Applies everywhere this text is used"; typing writes the dictionary, never the instance or the component | The same texts, through `boundDefault` |
| A call handed to one other call (`image={bild("hero", txt("alt.hero"))}`) | The code stays, with a field "Text in image" under it (`translationInside`) | — |
| An element's attribute (`alt={txt("…")}`, `set:html={txt("…")}`) | A text field among the element's fields (`set:html` is called Content), left out of the Attributes section | `set:html`: one text per text node, found by its place |

An entry that holds inline markup (`<br>`, `&nbsp;`, `<span class="…">`, the tags listed in `translationMarkup.ts`) is
typed as plain words: a `<br>` is a line break, an entity its character. What was typed is laid back over the entry by
the words both versions share; tags and untouched bytes never change, typed `<` `&` become entities, a typed line break a
`<br>`. Words typed exactly where two texts meet join the text whose word they stand against, else the one no space
parts them from, else the one before. On the canvas each text node of such an entry is its own target (`runs`). Any entity, known or not, makes the entry markup, so it is never escaped a second time. Markup
that is not inline (a block, a script, a comment, an image) is shown as its words, read-only, with the file to edit.
Plain words printed as HTML (`set:html`, a prop in the component's `htmlProps`) are written escaped.

Not covered: a quoted item of a page's list on the canvas (edited in the panel), the code of a helper call itself
(`bild("hero", …)` is still shown as code beside its text), items of a list reached through a name or a spread.

Where it lives: `src/editor/translationText.ts`, `translationSource.ts`, `translationSettings.ts`, `translationMarkup.ts` (pure),
`src/app/model/canvasTranslationText.ts` (canvas targets and the write), `src/app/shell/translationFields.ts` and
`src/features/props/TranslationField.tsx` (the Settings panel's field), `src/features/siteLocales/canvasLocales.ts` (the
language shown). Tests: `test/renderer/editor/translationText.test.ts`, `translationMarkup.test.ts`,
`test/renderer/app/canvasTranslationText.test.ts`, `test/renderer/props/listItemTranslations.test.ts`,
`listTranslationRows.test.js`, `test/renderer/preview/canvasPropItemText.test.js`.

### Writing a YAML scalar

Only the scalar's bytes change; comments on the line, indentation and every other key stay. The scalar keeps
its style when that style can spell the words: plain stays plain, `'…'` stays single quoted (a `'` doubled),
`"…"` stays double quoted (JSON escapes, which are YAML's). A plain scalar that cannot spell the words (a
`: `, a ` #`, a leading indicator such as `-` or `#`, a word YAML reads as another type such as `true` or
`12`, a newline) and a single-quoted one that cannot (a newline, a control character) become double quoted,
the one YAML style with escapes: the same rule the CMS YAML writer follows (`electron/content/formats/yaml.ts`).
A typed newline is therefore written as `\n` inside double quotes, never as a second line. Every encoding is
read back with the `yaml` package before it is written (an assertion).

In JavaScript a newline is written `\n` in `'…'` and `"…"` (both styles have the escape) and as a real line
break in a backtick template, where `${` is written `\${`.

The literal keeps the quote style it was written in (`"`, `'`, a backtick template without holes, or JSON's
double quote), escaped as that style needs. Every byte but the literal is unchanged, and Undo writes the old
bytes back. A file that no longer holds the literal that was traced is never overwritten: the edit is
refused ("The data changed on disk while editing").

### Refused, with the file to edit instead

The tracing never runs project code. A value that is not one plain string is not editable in place; the
double click names why and where (`preview.text.source.blocked.<reason>`), nothing is written.

| Reason | Shape |
|---|---|
| `concatenation` | `"a" + b` |
| `call` | a function the project does not write (`make("x")`, a package's), a method, a tagged template; the toast names it and its line |
| `multiline` | a YAML block scalar or a scalar folded over several lines |
| `template` | a template literal with `${}` holes |
| `mutable` | `let` / `var` |
| `computed` | a spread may supply it, any other expression |
| `prop` | a prop the file receives and nothing binds it |
| `ambiguous` | the name or key is written more than once |
| `not-text` | the path ends at an object or a list |

Silent, as before: a name the file does not write out (`post` in a CMS collection loop), a package, a file
that is not a project script or JSON (`runtime`, `missing`, `unsupported` are never listed as blocked).
Loop items whose words another item of the same loop repeats get no target, because the canvas finds text by
its words and could not tell which of the two was meant.

## Text a component renders from a prop

`canvasPropText.ts` offers the words a component prints from a prop (`{heading}`, or `set:html={heading}`) as
text to edit on the canvas, written to the prop on the instance the person double clicked, or added to it when
the instance showed the component's default. `canvasPropSites.ts` finds where a component shows each prop.

| Where the component puts the prop | Edited |
|---|---|
| `<p>{text}</p>`, `<Button>{label}</Button>` | Yes, as one text |
| `<p set:html={text} />` | Yes, one target per text run, with the format bar |
| `<Heading tag={headingTag}><Fragment set:html={heading} /></Heading>` (Lumos Card) | Yes: the component draws the element, so the frame finds the words by position inside it |
| `<Tag set:html={heading} />` where `Tag` is a variable of the component (a dynamic tag) | Yes, same way |
| `<Heading set:html={heading} />` where `Heading` is imported | No: an imported component takes `set:html` as its own prop |
| `<Fragment slot="aside" set:html={heading} />`, or words of the caller beside the fragment | No: the position the frame counts text by would not hold |
| An instance inside a loop or an expression | No: one attribute would stand for every copy |
| `heading={title}` on the instance | The source the binding leads to (escaped, when the component prints it as HTML) |
| A binding that leads to no one string (`a + b`, `cond ? x : y`, a call, data holding markup) | Refused by name, with the file to edit, like any other bound text; never written |

Pointing at these words outlines and names them at once, with nothing selected (`frameTextMarks.ts`,
`hoverBeforeSelect`); a single click selects the component and picks the words (solid outline and tag, the
component drawn as their parent).

Read-only prop text (a refused binding: a computed value, a value other loop items share) is hovered, picked and
dashed the same way, in every loop copy, because being read only decides what a double click does (it says why and
where to edit, and writes nothing), never whether the words can be selected. Words that are their component's own
root select the component alone, editable or not.

The first 4,000 instances of a page are read, in tree order, and the edits kept are bounded by the catalog.

Repeated instances each get their own target (keyed by instance), so typing in one writes that instance only.
Tests: `test/renderer/preview/canvasPropTextComponents.test.js` (the finder on Card-shaped components) and
`test/electron/preload/componentPropTextCanvas.test.js` (a real window: double click, type, the page file
changes only in the prop literal, one Undo restores every byte).

## The cue

| Moment | Shown | Where |
|---|---|---|
| Pointer on the element, or the element selected | Nothing: not even for one frame | — |
| Typing in it (from the double click that opens the editor) | "Editing source" + `src/lib/homepage/content.ts › aiCallout1.body` (path highlighted, start-truncated), plus "Used in N places" when N is more than 1 | `CanvasTextSourceCue`, under the element's bottom edge and left-aligned with it (`canvasSourceCue`, from `avb:text-active`'s `rect`; `sourceCuePlace`) |
| Saved | toast "Updated {path} in {file}" with **Undo** | `reportActionToast` |
| Not editable | the refusal sentence above, its file followed by the line (`src/lib/content.ts:3`) when the trace knows it | toast, from `avb:text-refused` with `reason: 'source-blocked'` and the blocked text's `key` |

While typing, the selection keeps its outline but its name tag above goes: an element's tag, a component
instance's parent tag, and a text mark's tag alike (`styles.css`, keyed on the `#stacki-canvas-text-editor`
marker that `canvasTextOverlay.ts` adds on `avb:text-active` and removes on `avb:text-inactive`). The tag is
back in the first frame after editing ends. Shared words (CMS, variable) keep the tag as their warning
("Shared CMS content · changes other uses too"), with the name left out.

The chip goes directly above the element only when there is no room below it in the window (there is no
name tag to clear while typing). With room for neither it is pinned to the window's bottom.

A hover hint ("Double-click to edit · updates …") was dropped: it was set on `avb:hover-node` and cleared by
the next frame message of any other kind, so it showed as a one-frame flash on every hover. The cue now
belongs to editing alone.

"Used in N places" counts the places on the page that resolve to the same literal. Other pages that import
the same module are not counted; their dev-server renders update when the write lands.

## Where it lives

| Piece | File |
|---|---|
| Tracing a path to its literal, escaping, rewriting (pure) | `src/editor/boundText.ts` |
| Walking a YAML file to one scalar, and its encoding | `src/editor/boundTextYaml.ts` |
| Targets per text and loop item, blocked list, write and toast | `src/app/model/canvasBoundText.ts` |
| Props bound to a path, and to a loop's items | `src/app/model/canvasPropText.ts` (`bound`, `boundList`, `boundCollection`) |
| Collection loops: the list's collection, field path, entries, write | `src/app/model/canvasCollectionText.ts`; host `contentCollectionHost` in `canvasTextContent.ts` |
| Host: read modules, write them as one history step | `src/app/shell/desktopCanvasText.ts` (Studio: page frontmatter only) |
| Catalog `blocked`, refusal `key`, `avb:text-active.rect` | `shared/properties/canvasText.ts`, `canvasTextOverlay.ts` |
| Frame: refuses a double click on blocked text; posts the editing box | `electron/preload/frameText.ts`, `frameTextSession.ts` |
| Rebuild after a write beside the page | `src/features/preview/canvasTextRefresh.ts` |

## Tests

`test/renderer/preview/boundText.test.js` (tracing for each source kind, escaping and round trips, byte-exact
rewrites and undo, refusals, multiple use, loops, contracts, a JSDOM double click that opens the editor and a
save that writes the source and not the markup, the refusal of blocked text) and
`test/renderer/preview/boundTextCalls.test.js` (the reported YAML shape end to end through the planner, the
accepted-shape table byte for byte, every awkward typed text through every YAML and JavaScript quote, the
refused-shape table with pinned reasons, lines and sentences, undo) and
`test/renderer/preview/canvasSourceCue.test.js` (the chip; its place below the element and the flip above
the element; the Settings panel draws nothing) and `test/renderer/preview/canvasSourceCueFrames.test.js` (a
per-frame recording of the real canvas text hook: no frame draws the chip while the pointer moves over bound
text; the chip appears with the message that opens the editor) and
`test/renderer/preview/canvasEditingTagChromium.test.js` (in Chromium, with the real overlays and styles: no
frame while typing shows the name tag, no frame shows the tag and the chip together, the tag is back in the
first frame after; for an element, a component instance's text and a text mark).

## Only text is dashed

The dashed outline on a selected instance says "the words here are a prop you can type in". It is drawn on elements whose
text or HTML a prop prints, directly or worked out from a text prop (`set:html={formatHeading(heading)}`, `heading.split(" ")
.map(…)`). An element a list or object prop drives (`buttons.map(…)` inside a ButtonWrapper, a component handed an object) is
not text of that prop and gets no dashed outline; neither do the labels of a loop's items (`button.label`), which no click on
the canvas can open a field for (`readSites` in `src/app/model/canvasPropSites.ts`; `canvasPropDerivedText.test.js`).

