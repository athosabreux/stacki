# Fork-Notizen (athosabreux/stacki)

Eigene, erweiterte Fassung von [flowtricks/stacki](https://github.com/flowtricks/stacki) (MIT).
Die App heisst weiterhin **„Stacki“** und ist für **alle** Websites gedacht, nicht nur für eine.
Nichts Kundenspezifisches einbauen.

## Ziele (Stand 2026-12-19)

1. **Mehrsprachige Websites (Pflicht).** Vorbild ist immer **Webflow Localization**:
   - Locale-Switcher oben in der Leiste; dieselbe Seite in jeder Sprache ansehen.
   - Eine Primärsprache; weitere Sprachen **erben** von ihr, bis ein Text pro Sprache
     überschrieben wird. Überschreiben pro Feld/Text, zurücksetzen auf „erbt“.
   - Sichtbar machen, welche Texte in einer Sprache übersetzt sind und welche noch erben/fehlen.
   - CMS-Einträge: Felder pro Sprache, Status pro Sprache.
2. **Sanity: beide Formen lesen und schreiben**
   - `sanity-plugin-internationalized-array`: `[{_key, _type, language, value}]`
   - Objekt mit festen Sprachfeldern: `{de: …, en: …}`
   - Anzeige als „Deutsch / English“ (Sprachname), nicht als technische Typnamen.
3. **Verweise (references) zeigen Namen statt IDs** — Titel wie im Studio aus `preview.select.title`
   des Zieltyps; zweisprachige Titel in der aktuellen Sprache.
4. **Listen-Titel** dürfen auf zweisprachige Felder zeigen (`title.0.value`, `title[language=="de"]`).
5. **Astro-Seiten-i18n:** Übersetzungsaufrufe (`t("key")`, `txt("key")` …) auf der Leinwand als
   echten Text zeigen und bearbeiten; Änderung landet in der Sprachdatei der gewählten Sprache.
6. **Updates der offiziellen App abgeschaltet** — sonst überschreibt ein Auto-Update den Fork.

## Aufbau

- Lokal: `~/Documents/Websites/Stacki`
- Zweig mit unseren Erweiterungen: `erweitert`
- `origin` = athosabreux/stacki, `upstream` = flowtricks/stacki
- Unsere Änderungen sind **kleine, einzeln benannte Commits**, damit ein Rebase leicht bleibt.
  Neue Dateien bevorzugen statt bestehende umzuschreiben.
- Code-Regeln: `AGENTS.md` des Originals (kein `any`, Parser an Grenzen, Tests unter `node:test`,
  Skripte in TypeScript, keine Shell-Skripte).

## Bauen

```
npm ci
node scripts/fork/buildMac.mts
```

Ergebnis: `release/mac-arm64/Stacki.app` (unsigniert; beim ersten Start Rechtsklick → Öffnen).

## Update vom Original holen

```
git fetch upstream
git switch erweitert
git rebase upstream/main        # Konflikte lösen, dann: git rebase --continue
npm ci
env -u ELECTRON_RUN_AS_NODE npm test
node scripts/fork/buildMac.mts
git push --force-with-lease origin erweitert
```

## Erledigt / Offen

Siehe Abschnitt „Fortschritt“ unten; wird bei jedem Schritt nachgeführt.

## Fortschritt

- [x] A: Build-Skript, Auto-Update aus
- [x] Verweis-Titel aus `preview.title` (auch wenn der Titel übersetzt ist)
- [x] Zweisprachige Sanity-Felder (beide Formen) als Sprachfelder, siehe „Entwurf: Übersetzte Sanity-Felder“
- [x] Listen-Titel aus zweisprachigen Feldern
- [x] Sprachumschalter auf der Leinwand (Astro-i18n-Routen), Menü nach Webflow (Suche, „Primärsprache“, „Alle Sprachen verwalten“)
- [x] Übersetzungstexte auf der Leinwand und im Einstellungs-Panel bearbeiten (Zweig `feat/sprachumschalter`)
- [ ] Später (Webflow kann es, hier noch nicht gebaut): Sichtbarkeit eines Elements pro Sprache und
      Klassen-/Style-Overrides pro Sprache.
- [ ] Später: Übersicht „übersetzt / erbt noch / fehlt“ über alle Schlüssel einer Sprache.
- [ ] Später: Panel „Sprachen“ nach Webflow Localize (Locales-Tabelle, Routing, hreflang), KI-Übersetzung (Ton, Ausschlüsse, Glossar), `@label:<sprache>`/`@group:<sprache>` für Prop-Beschriftungen.

## Entwurf: Übersetzte Sanity-Felder („localized“)

**Ziel.** Ein übersetztes Feld erscheint im CMS-Panel unter seinem eigenen Titel, mit einem Editor pro Sprache
(„Deutsch“, „English“) in der passenden Art (Zeile, langer Text, Rich Text). Keine Zeilen „Internationalized array
string value“, kein rohes `language`-Feld, kein Hinzufügen/Entfernen von Zeilen.

**Feldart.** Neue Art im gemeinsamen Vertrag (`shared/properties/cmsRemoteSchema.ts`):
`{ kind: 'localized', storage, languages, of }`. `of` ist ein `RemotePlainType` (alles außer `localized`), damit
„übersetzt in übersetzt“ gar nicht ausdrückbar ist. `storage` sagt, wie zurückgeschrieben wird:

- `{ shape: 'array', valueType, languageIn }`: `sanity-plugin-internationalized-array`,
  `[{ _key, _type: valueType, language, value }]`. `languageIn: 'key'` ist die alte Form bis Plugin-Version 4
  (`_key` ist die Sprache, kein `language`).
- `{ shape: 'object', typeName? }`: Objekt mit Sprachschlüsseln, `{ de: …, en: … }`.

**Erkennen** (ohne Code auszuführen, wie der übrige Schema-Leser):

1. Aus dem Schema (`electron/content/sanitySchema.ts`): Typname `internationalizedArray<Pascal>`; der innere Typ
   kommt aus `fieldTypes` der Plugin-Konfiguration oder aus dem Namen (`BlockContent` → `blockContent`, aufgelöst
   über das Schema des Projekts; Schreibweise wie lodash `upperFirst(camelCase())`, also `URL` → `Url`). Ist der
   innere Typ nicht lesbar, ist das Feld „offen“ (`unsettled`): Ein vorhandener Wert legt ihn fest; ohne Wert zeigt
   das Panel einen Hinweis statt eines Editors, damit kein Text in ein Rich-Text- oder Bildfeld geschrieben wird.
   Ein Objekt gilt als übersetzt, wenn **alle** Felder Sprachen sind, es mindestens zwei sind und alle denselben
   Typ haben.
2. Aus dem Wert, wenn das Schema nichts sagt (`electron/content/sanityFields.ts`): jede Zeile ist ein
   `internationalizedArray…Value` mit Sprache oder ein nacktes `{ _key, language, value }` ohne `_type`; bzw. alle
   Schlüssel sind Sprachen mit gleichartigen Werten. Gemischte oder unvollständige Listen bleiben normale Listen.

**Was als Sprache gilt** (`localizedObjectLanguages` in `shared/properties/cmsLocalized.ts`):

- Listet die Website ihre Sprachen, zählen **nur** diese Schlüssel. Es wird nichts geraten.
- Listet sie keine, wird vorsichtig geraten: zweibuchstabiger Code, den die Plattform kennt (optional mit
  Region/Schrift: `de-CH`, `pt_BR`), nur über Text (nie Zahlen/Schalter/Daten), und nicht eines der Wörter oder
  Einheiten, die auch Sprachcodes sind (`to`, `as`, `id`, `no`, `it`, `km`, `mi`, `hr` …). Hat das Feld im Schema
  einen Titel, muss er die Sprache nennen („Deutsch“, „German“, „DE“); dann gilt auch ein mehrdeutiger Code.
  Der Titel darf in Englisch, in der Sprache selbst, in einer der Nachbarsprachen (deutsche Website: „Englisch“,
  „Französisch“) oder in einer Oberflächensprache von Stacki stehen.
  Dreibuchstabige Codes zählen nie (`lat`, `lng`, `min`, `max`).
- **Preis der Sperrliste:** Die gesperrten Codes sind echte Sprachen (`it` Italienisch, `no` Norwegisch, `hr`
  Kroatisch, `tr` Türkisch, `tl` Filipino, `id` Indonesisch, `he` Hebräisch, `hi` Hindi …). Eine Website **ohne**
  lesbare Sprachliste und **ohne** Feldtitel wird in diesen Sprachen nicht als übersetzt erkannt (`{ en, it }`
  bleibt eine Gruppe mit zwei Feldern „en“ und „it“, bearbeitbar wie bisher). Das ist gewollt: Eine Gruppe als
  Gruppe zu zeigen verliert nichts; einen Link `{ to, as }` als „Tongaisch / Assamesisch“ zu zeigen ist falsch.
  Abhilfe auf der Website: Sprachliste in `sanity.config` als Literal, oder den Feldern Titel geben („Italiano“).
- Beim Lesen eines Objekts zählen nur die Schlüssel, die der Typ als Sprachen nennt; `alt`, `caption` usw. bleiben
  unangetastet im Wert.

**Sprachen** (`electron/content/sanityLocalization.ts`): aus `internationalizedArray({ languages: [...] })` in
`sanity.config.*`, als Literal oder über eine benannte Konstante; ersatzweise `supportedLanguages` von
`documentInternationalization`. Reihenfolge wie konfiguriert, die erste ist die Primärsprache. Liefert nur
laufender Code die Sprachen (Funktion), gelten die Sprachen aus den Werten, im Formular auch die der anderen
übersetzten Felder desselben Dokuments. Sprachen, Feldtypen und Plugin-Version kommen aus **einer** Datei
(`sanity.config.*` zuerst, dann die dem Projektstamm nächste); das Ergebnis wird behalten, solange diese Dateien
unverändert sind. Namen: `title` aus der Konfiguration,
sonst `Intl.DisplayNames` in der Oberflächensprache, sonst der Code.

**Schreiben** (`shared/properties/cmsLocalized.ts`, `withLocalizedValue`): Ein Schreibvorgang setzt weiterhin das
ganze Top-Level-Feld. Geändert wird nur der Eintrag der bearbeiteten Sprache; alle anderen bleiben Schlüssel für
Schlüssel erhalten. Fehlende Sprache: neuer Eintrag mit frischem `_key`, richtigem `_type` und `language` (in einer
alten Liste: `_key` = Sprache, wie die Nachbareinträge). Leeren entfernt den gezeigten Eintrag (ein doppelter
Eintrag derselben Sprache bleibt und rückt nach); ist keine Sprache mehr gefüllt, wird das Feld entfernt. Nur
Leerzeichen sind Text und löschen nichts. Eine Sprach-Gruppe als Listenelement behält `_key` und `_type`, auch leer.

**Oberfläche** (`src/features/cms/RemoteLocalizedEditor.tsx`, `RemoteLanguageScope.tsx`):

- Pro Sprache ein normales Feld (derselbe `RemoteField` wie überall), beschriftet mit dem Sprachnamen.
- Oben im Formular ein Sprachumschalter wie in Webflow: „Alle Sprachen“ (Standard) oder genau eine Sprache für
  alle übersetzten Felder. Er ändert nur die Anzeige, gespeichert wird immer das ganze Feld.
- Leere Zweitsprache: Hinweis „Erbt von Deutsch“ mit dem Text der Primärsprache. Das ist eine Lesehilfe; ob die
  Website selbst auf die Primärsprache zurückfällt, entscheidet ihr eigener Code.
- Markierung wie in Webflow: Eine Sprache mit eigenem Wert hat das Label in der Akzentfarbe (dieselbe Regel wie für
  jedes gefüllte Feld, `.prop-label.set`), eine erbende bleibt neutral. Ist eine Sprache gewählt, gilt das auch
  für das Label des Feldes selbst.
- Tabellen, Listenzeilen, Filter und Spalten zeigen den Wert der Primärsprache (`primaryView`).

**Titel in Listen und Verweisen** (`electron/content/sanityPreview.ts`): Titel, Untertitel, Verweis-Titel und
Tabellenspalten lesen einen übersetzten Wert in der Primärsprache, ohne das Schema zu kennen: erst der Eintrag der
Primärsprache (`language` oder `_key`), dann der erste Eintrag, dann die Sprachschlüssel eines Objekts, dann der
Wert selbst. Der Studio-Pfad `title.0.value` meint dasselbe Feld und wird genauso gelesen. In die Abfrage kommen
nur geprüfte Feldnamen, ganze Zahlen und Sprachcodes.

**Bewusst nicht in diesem Schritt:** Slug folgt nicht automatisch einem übersetzten Titel; Loops auf der Leinwand
binden ein übersetztes Feld noch nicht pro Sprache; Payload-Lokalisierung ist unverändert; ein Zurücksetzen-Knopf
„wieder erben“ ist das Leeren des Feldes.

## Abweichungen vom Original

Stellen, an denen der Fork das Verhalten oder eine Signatur des Originals ändert (nicht nur etwas hinzufügt). Bei
einem Rebase auf `upstream/main` sind das die Stellen, an denen Konflikte oder geänderte Tests zu erwarten sind.

| Was | Wo | Warum |
|---|---|---|
| Vorschau-Pfade dürfen Zahlen-Schritte enthalten (`title.0.value`, `photos.0`) | `PREVIEW_PATH` in `electron/content/sanitySchema.ts` und `shared/properties/cmsRemoteSchema.ts`, `PATH` in `sanityPreview.ts` | Das Studio schreibt so in eine übersetzte Liste; vorher wurde der Pfad verworfen. Nebenwirkung: `media: "photos.0"` wird jetzt gelesen (erstes Bild) statt ignoriert. |
| Test „the list preview names plain paths only“ erwartet `media: 'photos.0'` statt `undefined` | `test/electron/content/sanitySchema.test.js` | Folge der Zeile darüber. |
| Titel-Abfrage: jedes Namensfeld wird als Text gelesen (`string(title)` …) und davor als Übersetzung | `fallbackTitle`/`read` in `sanityPreview.ts`; Verweis-Abfrage in `sanityContent.ts` | Ein Titel, der kein Text ist (Liste, Objekt), blockiert sonst das nächste Namensfeld; die Zeile zeigte dann die ID. Zahlen als Titel werden zu Text. |
| Test „Sanity rows are still titled by title, name, heading, label, then slug“ prüft die Reihenfolge statt des genauen Abfragetexts | `test/electron/content/entryTitle.test.js` | Folge der Zeile darüber. |
| Untertitel-Teile und Tabellenspalten lesen zuerst die Übersetzung, dann den Wert | `read` in `sanityPreview.ts`, `cellsProjection` in `sanityContent.ts` (jetzt exportiert, für den Test) | Primärsprache statt Rohliste. |
| `sanityReferenceOptions(target, asked, …)`: zweiter Parameter ist die Typenliste **oder** `{ types, languages }` | `electron/content/sanityContent.ts` | Sprachen für übersetzte Titel; Aufrufe des Originals mit der Typenliste gelten unverändert. |
| `sanityDocuments(…, columns, languages = [])`, `sanityDocumentSchema(…, lists, localization)`, `sanityTypeOutline(…, lists, localization)`: je ein zusätzlicher letzter Parameter mit Vorgabe | `sanityContent.ts`, `sanitySchema.ts` | Rein additiv. |
| `titleSelection(types, languages, titleOf)` | `sanityPreview.ts` | Funktion stammt aus dem Fork (872150c24), nicht aus dem Original. |
| `typeOf` ist in `typeOf`/`typeNamed` geteilt; `case 'object'` prüft zuerst auf eine Sprach-Gruppe | `sanitySchema.ts` | Eine Gruppe aus lauter Sprachen wird zu **einem** übersetzten Feld statt zu einer Gruppe (nur mit belegten Sprachen, siehe Entwurf). |
| `inferType` erkennt Übersetzungen im Wert | `sanityFields.ts` | Vorher: normale Liste/Gruppe. |
| `RemoteType` hat die Art `localized`; jede erschöpfende `switch`-Stelle hat einen Fall dafür | `shared/properties/cmsRemoteSchema.ts` und die Stellen in `src/features/cms/**`, `src/features/props/loopCatalog.ts`, `electron/content/sanitySite.ts` | Neue Feldart. Kommt im Original eine neue `switch`-Stelle dazu, meldet der Compiler sie. |
| Neue Dateien in `studio/scripts/shared-source.json` | vier Einträge | Sonst baut Stacki Studio nicht. |


## Entwurf: Übersetzungstexte bearbeiten (Astro-Seiten-i18n)

**Ziel.** `{t("nav.home")}` und `heading={t("card.title")}` sind kein Code mehr, sondern Text in der Sprache, die
die Leinwand gerade zeigt. Vorbild ist Webflow Localization: Die Primärsprache ist die Quelle; eine weitere Sprache
zeigt deren Text, solange sie keinen eigenen Eintrag hat („erbt“). Tippen legt den Eintrag dieser Sprache an,
„Auf geerbten Text zurücksetzen“ entfernt ihn wieder. Die Sprache kommt vom Sprachumschalter (Adresse der Leinwand).

**Erkannte Wörterbuch-Formen** (allein an den Sprachcodes aus `astro.config` → `i18n` erkannt, nie an Dateinamen):

| Form | Beispiel |
|---|---|
| Schlüssel zuerst | `export const ui = { "nav.home": { de: "Start", en: "Home" } }` |
| Sprache zuerst (Astro-Rezept) | `export const ui = { en: { "nav.home": "Home" }, de: { … } }`, auch `{ en, de }` aus Importen |
| Eine Datei pro Sprache | `src/i18n/en.json`, `locales/de/common.json`, auch `import.meta.glob('./locales/*.json')`, YAML, `export default { … }` |

Schlüssel dürfen flach (`"nav.home"`) oder verschachtelt (`nav: { home }`) geschrieben sein.

**Erkannte Übersetzungsfunktion und ihr Wörterbuch.** Ein Aufruf zählt, wenn er genau ein Zeichenketten-Literal als
Argument hat und sein Name im Frontmatter an einen Import oder an das Ergebnis eines Aufrufs gebunden ist
(`const t = useTranslations(lang)`, `const { t } = useI18n()`, `import { t } from …`). Die so benannte Funktion wird
dann **gelesen, nie ausgeführt**, samt den Funktionen, die sie aufruft (höchstens drei Schritte weit): Nur Objekte und
Datendateien, die sie selbst liest, können das Wörterbuch sein, zuerst die, in die sie hineingreift (`ui[lang][key]`),
dann die nur genannten. Ein Objekt, das die Funktion gar nicht erwähnt (Routen-Tabelle neben dem Wörterbuch, Labels
einer anderen Hilfsfunktion), ist keins, egal wie es aussieht. Enthalten zwei gelesene Objekte denselben Schlüssel,
wird **nichts** gewählt (dann `.stacki/i18n.json`). `const titel = t("seite.titel")` gefolgt von `{titel}` zählt ebenfalls.

**Wenn die Erkennung nicht reicht: `.stacki/i18n.json`** (alle Felder optional, ersetzen jeweils die Erkennung):

```json
{ "functions": ["t", "txt"], "dictionary": "src/i18n/ui.ts", "fallback": true }
```

- `functions`: nur diese Namen sind Übersetzungsaufrufe. Findet das Lesen der Funktion kein Wörterbuch, werden die
  Dateien um sie herum durchsucht (die Einstellung bürgt für die Funktion).
- `dictionary`: die Wörterbuch-Datei; mit `{locale}`, wenn jede Sprache eine eigene Datei hat
  (`"src/i18n/{locale}.json"`). Eine einzelne YAML-Datei für alle Sprachen wird nicht gelesen und vom Parser abgelehnt.
- `fallback`: ob die Website bei fehlendem Eintrag den Text der Primärsprache zeigt (siehe „Zurücksetzen“).

Eine fehlerhafte Datei wird einmal gemeldet und dann ignoriert.

**Zurücksetzen (Reset).** Entfernt den Eintrag der Sprache. Das ist nur sicher, wenn die Website dann den Text der
Primärsprache zeigt; in streng typisierten Wörterbüchern (`as const`, `Record<Key, string>`) kann ein fehlender
Eintrag sonst `astro check` brechen oder „undefined“ anzeigen. Reset wird deshalb nur angeboten, wenn die
Übersetzungsfunktion das Wörterbuch erkennbar **zweimal liest, mit `||` oder `??` dazwischen**
(`ui[lang][key] || ui[defaultLang][key]`, `eintrag[locale] || eintrag.de`), oder `"fallback": true` gesetzt ist, und nie
für die Primärsprache. Ein `||`/`??` zwischen irgendetwas anderem (`lang ?? defaultLang`, der Schlüssel selbst, ein
Funktionsaufruf) zählt nicht. Einen Eintrag **anlegen** ist immer erlaubt. Reset entfernt die eigene Zeile samt eigenem
Komma, dem Kommentar daneben und einer Notiz direkt darüber. Eine Kommentarzeile darüber gilt als
**Gruppenüberschrift und bleibt stehen**, wenn über ihr eine Leerzeile oder die öffnende Klammer steht (der Eintrag ist
dann der erste seiner Gruppe) oder wenn sie eine Linie zeichnet (drei oder mehr von `─ - = * #`, z. B.
`// ── Navigation ───`). Im Zweifel bleibt der Kommentar.

**Leerer Eintrag.** `en: ""` gilt als eigener (leerer) Eintrag: Feld leer, Label blau, Reset verfügbar. Nur bei einem
`||`-Fallback (oder `"fallback": true`) zeigt die Seite an seiner Stelle den Primärtext; dann steht er als Platzhalter
im Feld und die Leinwand findet ihn. Bei `??` oder ohne erkannten Fallback zeigt die Seite dort nichts.

**Sicherheit.** Nur Literal-Schlüssel und einfache Zeichenketten. Geschrieben wird ausschliesslich die Zeichenkette
selbst bzw. ein neuer Eintrag hinter dem letzten Eintrag des Objekts (Einrückung, Anführungszeichen, Komma und
Zeilenenden wie in der Datei; ein Kommentar neben dem letzten Eintrag bleibt bei ihm). Reset schneidet nur die eigene
Zeile samt eigenem Komma und Kommentar heraus. Ein BOM am Dateianfang bleibt erhalten. Hat sich die Datei seit dem
Lesen geändert oder würde das Ergebnis schlechter parsen (JSON: nicht mehr gültig), wird nichts geschrieben. Jeder
Schreibvorgang ist ein Undo-Schritt. Alles andere (dynamischer Schlüssel, Spread, Eintrag ist kein Text, Aufruf in
einer Schleife) bleibt Code wie bisher.

**Grenzen (bewusst):**
- In YAML-Dateien wird ein vorhandener Text geändert, aber kein fehlender Eintrag angelegt (Feld bleibt „erbt“, nur lesbar).
- Fehlt einer Sprache der ganze Zweig im Wörterbuch (`en: { … }` gibt es nicht), wird geerbt angezeigt, aber nicht geschrieben.
- Ist eine Sprache nur ein zweiter Name für das Objekt einer anderen (`{ en, de: en }`), wird sie angezeigt, aber nie
  geschrieben: der Schreibvorgang würde die andere Sprache ändern.
- Schreibt eine Sprache ihre Schlüssel verschachtelt und die andere flach, wird der Text unter beiden Schreibweisen
  gefunden; ein neuer Eintrag folgt der Schreibweise der Zielsprache, wenn beide Dateien je einheitlich sind, sonst der
  der Primärsprache.
- Die Leinwand findet Text über seine Wörter. Fällt das `t` der Website bei fehlendem Eintrag **nicht** auf die
  Primärsprache zurück, zeigt die Seite dort nichts Passendes; der Text ist dann nur im Einstellungs-Panel bearbeitbar.
- `set:html={t("…")}` an einem Element und Aufrufe innerhalb von Schleifen sind noch Code.
- Nur Desktop; Studio liest diese Texte noch nicht.

**Sprachumschalter.** Sprachen, `base` und `trailingSlash` kommen aus der Config; der `base`-Pfad wird vor dem Lesen
des Sprachordners entfernt, `defaultLocale` darf der `path` einer `{ path, codes }`-Sprache sein, Codes wie `pt_BR`
werden als `pt-BR` benannt. Gibt es die Seite in der gewählten Sprache nicht, bleibt die Leinwand stehen und ein
Hinweis sagt es. **Offen:** Seiten, die es in einer Sprache nur über Astros `i18n.fallback` (Rewrite) gibt, haben keine
eigene Seitendatei; sie werden noch nicht als reine Vorschau geladen (dafür bräuchte es einen Vorschau-Weg ohne
Seiten- oder Integrations-Eintrag, wie ihn injizierte Routen haben), sondern ebenfalls mit dem Hinweis beantwortet. Die aktuelle Sprache liegt in einem kleinen Store (`canvasLocales.ts`), den das Projektfenster füllt,
nicht der Umschalter selbst.

**Wo es liegt (neue Dateien, damit ein Rebase leicht bleibt):**

| Teil | Datei |
|---|---|
| Wörterbuch lesen, Eintrag einfügen/entfernen (rein) | `src/editor/translationSource.ts` |
| Aufruf erkennen, Sprache auflösen, Vererbung (rein) | `src/editor/translationText.ts` |
| `.stacki/i18n.json` (Parser) | `src/editor/translationSettings.ts` |
| Leinwand-Texte, Prop-Texte, Schreiben mit Undo | `src/app/model/canvasTranslationText.ts` |
| Feld im Einstellungs-Panel | `src/features/props/TranslationField.tsx`, `src/app/shell/translationFields.ts`, `src/app/model/translationFieldModel.ts` |
| Aktuelle Sprache der Leinwand | `src/features/siteLocales/canvasLocales.ts` |

Berührte Originaldateien (klein gehalten): `desktopCanvasText.ts` (Einhängen), `AppPanes.tsx` (zwei Hooks),
`PropField.tsx` + `propFieldExtras.ts` (Feld-Erweiterung `translation`), `AppShell.tsx` (Umschalter), Kataloge `shell.ts`.
