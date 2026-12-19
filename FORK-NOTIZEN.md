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
   über das Schema des Projekts). Ein Objekt gilt als übersetzt, wenn **alle** Felder Sprachen sind, es mindestens
   zwei sind und alle denselben Typ haben. „Sprache“ heißt: steht in der Sprachliste der Website, oder ist ein
   zweibuchstabiger Code, den die Plattform kennt (optional mit Region/Schrift: `de-CH`, `pt_BR`). Dreibuchstabige
   Codes zählen absichtlich nicht (`lat`, `lng`, `min`, `max`). Nur geratene Codes gelten außerdem nur für Text
   (nicht für Zahlen/Schalter/Daten: `km`/`mi`, `hr`/`mn` sind Einheiten); Sprachen aus der Sprachliste der Website
   gelten für jeden Typ.
2. Aus dem Wert, wenn das Schema nichts sagt (`electron/content/sanityFields.ts`): jede Zeile ist ein
   `internationalizedArray…Value` mit Sprache; bzw. alle Schlüssel sind Sprachen mit gleichartigen Werten.
   Gemischte oder unvollständige Listen bleiben normale Listen.

**Sprachen** (`electron/content/sanityLocalization.ts`): aus `internationalizedArray({ languages: [...] })` in
`sanity.config.*`, als Literal oder über eine benannte Konstante; ersatzweise `supportedLanguages` von
`documentInternationalization`. Reihenfolge wie konfiguriert, die erste ist die Primärsprache. Liefert nur
laufender Code die Sprachen (Funktion), gelten die Sprachen aus den Werten. Namen: `title` aus der Konfiguration,
sonst `Intl.DisplayNames` in der Oberflächensprache, sonst der Code.

**Schreiben** (`shared/properties/cmsLocalized.ts`, `withLocalizedValue`): Ein Schreibvorgang setzt weiterhin das
ganze Top-Level-Feld. Geändert wird nur der Eintrag der bearbeiteten Sprache; alle anderen bleiben Schlüssel für
Schlüssel erhalten. Fehlende Sprache: neuer Eintrag mit frischem `_key`, richtigem `_type` und `language` (in einer
alten Liste: `_key` = Sprache, wie die Nachbareinträge). Leeren entfernt den Eintrag; ist keine Sprache mehr
gefüllt, wird das Feld entfernt.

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
