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

- [ ] A: Build-Skript, Auto-Update aus
- [x] Verweis-Titel aus `preview.title` (auch wenn der Titel übersetzt ist)
- [x] Zweisprachige Sanity-Felder (beide Formen) als Sprachfelder, siehe „Entwurf: Übersetzte Sanity-Felder“
- [x] Listen-Titel aus zweisprachigen Feldern
- [ ] Sprachumschalter auf der Leinwand (Astro-i18n-Routen)
- [ ] Übersetzungstexte auf der Leinwand bearbeiten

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
