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
- [x] Seitennamen unabhängig vom SEO-Titel (Webflow: „Name“ der Seite), Sprachordner im Seiten-Panel unsichtbar,
      siehe „Entwurf: Seitennamen und Sprachordner“
- [x] Seiten-Panel und Seitenmenü der Titelleiste nach Webflow: Abschnitte „Seiten“, „CMS-Sammlungsseiten“,
      „Hilfsseiten“, keine Adresszeile unter den Namen, Eintragsliste einer Vorlage mit lesbaren Namen,
      siehe „Entwurf: Seiten-Abschnitte und Seitenmenü“
- [x] Sprachumschalter findet `/` und `/about` einer Website mit `[...lang]/`-Ordner (Rest-Parameter darf leer sein)
- [x] Eigenschaften einer Komponenten-Instanz nach Webflow: `@label:<sprache>`/`@group:<sprache>`, aufklappbare
      Abschnitte, `@hidden`, Sprach-Prop aus der Anfrage versteckt, Link-Feld mit Typ/Seite/„Öffnen in“,
      `localizedPath("/pfad", locale)` als Seite, Schalter „Sichtbar | Versteckt“ / „Ja | Nein“
      (siehe docs/component-properties.md, „How an instance shows the props“)
- [x] CMS-Listenzeilen mit Vorschaubild und lesbarem Titel (Galerie aus `mediaBlock`), siehe „Entwurf: Listenzeilen mit Bild“
- [x] Variablen-Panel wie Webflow-Collections: Sammlungsname/Reihenfolge aus `@collection`/`@order`, Modi „Base/Dark“,
      Kommentar-Gruppen in Modus-Tabellen, Breakpoints als Spalten, lokale Variablen ausblendbar,
      siehe „Entwurf: Variablen als Collections“
- [ ] Später (Webflow kann es, hier noch nicht gebaut): Sichtbarkeit eines Elements pro Sprache und
      Klassen-/Style-Overrides pro Sprache.
- [x] Übersicht „übersetzt / erbt noch“ pro Sprache über alle Texte (Wörterbücher und CMS-Felder), siehe „Entwurf: Panel Sprachen“
- [x] Assets: Bild-Stapel aus Größenvarianten (wie Lightroom) und Hochladen mit Breiten, Format und Qualität,
      siehe „Entwurf: Bild-Stapel und Hochladen mit Größen“
- [x] Panel „Sprachen“ nach Webflow Localize (Sprachen-Tabelle, Übersetzungsstand, hreflang-Prüfung), siehe „Entwurf: Panel Sprachen“
- [x] Bilder in Listen- und Objekt-Props wählen und hochladen wie ein einzelnes Bild-Prop (Import im Frontmatter),
      Vorschaubild in jeder Listenzeile, siehe „Entwurf: Bilder in Listen und Objekt-Props“
- Entschieden (2026-12-20): **keine Weiterleitung nach Browsersprache** und **kein Schalter „Sprache veröffentlichen“**
  (Webflow hat beides). Die Website entscheidet selbst, welche Sprache ein Besucher sieht; jede Sprache in der
  astro.config ist veröffentlicht.
- Entschieden (2026-12-20): **keine KI-Übersetzung.** Die Übersetzungen schreibt der Nutzer selbst; Ton, Ausschlüsse
  und Glossar für eine maschinelle Übersetzung werden nicht gebaut.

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

## Entwurf: Seitennamen und Sprachordner

**Ziel.** Eine Seite heisst im Seiten-Panel, im Seiten-Umschalter der Titelleiste, im Brotkrümel, im Link-Feld, in der
Sitemap, in Pins und Hinweisen so, wie der Nutzer sie nennt, nie wie ihr SEO-Titel. Vorbild ist Webflow: „Name“ der
Seite und SEO-Titel sind zwei Felder. Der gescannte `title` bleibt für SEO erhalten, benennt aber nichts mehr.

**Name setzen.** Seiteneinstellungen (Zahnrad an der Zeile) → Allgemein → „Name“; bei Ordnern im Umbenennen-Fenster
über dem URL-Namen. Enter oder Verlassen des Feldes speichert. Leeren (oder den Vorschlag wieder eintippen) entfernt
den Namen. Es wird keine Seitendatei angefasst, die Adresse bleibt.

**Wo es liegt.** `.stacki/pages.json`, neben der Reihenfolge: `"names": { "about.astro": "Über uns", "blog/": "Journal" }`.
Schlüssel wie bei `entries` (relativ zu `src/pages`, Ordner mit `/` am Ende). Fehlt, wenn nichts benannt ist, damit
bestehende Dateien Byte für Byte gleich bleiben. Parser: `shared/properties/pageOrder.ts` (`parsePageOrder`,
`withPageName`, `movePageOrderKeys`); CLI-Register: `shared/properties/cli/files/pagesFile.ts`. Benennt Stacki eine
Seite oder einen Ordner um oder verschiebt sie, wandert der Name mit (`pageRenamePlan.ts`); beim Startseiten-Tausch
bleibt der Name bei seiner Datei (`pageSettingsPlan.ts`). Löschen (einzeln oder mehrere im Auswahlmodus) entfernt die
Namen der gelöschten Seiten und Ordner im selben Schritt (`forgottenNames`), Undo bringt sie zurück; eine später
angelegte Seite am selben Pfad erbt also keinen alten Namen. Der Platz in `entries` bleibt wie bisher stehen.
Ein von Hand eingetragener Name mit Leerzeichen am Rand wird beim Lesen gekürzt, nicht abgelehnt.

**Vorschlag ohne eigenen Namen** (`src/lib/pageName.ts`, `pageDefaultLabel`):

| Datei | Name |
|---|---|
| `index.astro`, `[...lang]/index.astro`, `en/index.astro` | „Startseite“ / „Home“ (Wort der Oberfläche) |
| `blog/index.astro` | wie der Ordner: „Blog“ (bzw. dessen eigener Name) |
| `early-access.astro`, `about.astro`, `404.astro` | „Early Access“, „About“, „404“ |
| `apartment/[slug].astro` | „Apartment-Vorlage“ |
| `[seite].astro`, `[...lang]/[seite].astro` | „Seite-Vorlage“ (nach dem Parameter, weil kein eigener Ordner da ist) |
| `[bereich]/[slug].astro` | „Bereich-Vorlage“ |

Binde- und Unterstriche werden Leerzeichen, jedes Wort beginnt gross. Abkürzungen kennt die Regel nicht („faq“ wird
„Faq“); dafür ist das Namensfeld da.

**Sprachordner sind unsichtbar** (Entscheid des Eigentümers). Ein Ordner der obersten Ebene, der nur für die Sprache
steht, bekommt im Seiten-Panel keine Zeile und benennt nichts: `[lang]`, `[...lang]`, `[locale]`, `[...locale]`, oder
ein Ordner, der wie eine Sprache aus `astro.config` → `i18n.locales` heisst (nicht die Primärsprache, solange ihre
Seiten ohne Ordner an der Wurzel liegen). Seine Seiten und Ordner stehen auf der obersten Ebene, gemischt mit den
Seiten daneben, sortiert nach `pages.json`. Die Zeile zeigt die Adresse ohne den Parameter (`/about` statt
`/[...lang]/about`); ein echter Sprachordner bleibt in der Adresse (`/en/about`). Nur die oberste Ebene zählt, weil
Astro die Sprache an den Anfang der Adresse stellt.

- Nur die Anzeige ändert sich. Dateien, Routen, Schlüssel in `pages.json`, Auswahl und Löschen arbeiten mit dem echten
  Pfad. Der unsichtbare Ordner ist auch im Auswahlmodus keine Zeile: „Alles auswählen“ wählt seine Seiten einzeln.
- Reihenfolge per Drag: Die oberste Ebene ist eine Liste über beide Ordner hinweg (`reorderPageEntries` schreibt sie
  als einen Lauf). Es wird dabei nie eine Datei verschoben.
- Drop auf die oberste Ebene (`pageDropDirectory`): Eine Seite aus einem Unterordner des Sprachordners landet im
  Sprachordner selbst, nicht in `src/pages`; eine Seite, die schon dort liegt, bleibt, wo sie ist. Aus dem Sprachordner
  heraus kommt eine Seite nur, wenn man sie bewusst auf eine sichtbare Ordnerzeile zieht, oder über das Feld „Ordner“
  in den Seiteneinstellungen (dort stehen weiterhin die echten Pfade).
- Bei einer Website mit einem Ordner je Sprache (`about.astro` und `en/about.astro`) stehen dadurch zwei Zeilen „About“
  untereinander, unterscheidbar an der Adresse darunter. Das folgt aus dem Entscheid; siehe „Offen“.

**Die Startseite** (`homePagesOf` in `shared/properties/pageSettings.ts`) ist die Index-Seite, die die Wurzel bedient:
`index.*` an der Wurzel, und wo es keine gibt, die `index.*` direkt im Sprach-Parameter-Ordner (`[...lang]/index.astro`,
auch `[lang]`, `[locale]`, `[...locale]`). Sie trägt das Haus-Icon, zeigt in den Seiteneinstellungen das Abzeichen
„Startseite“, lässt sich weder einzeln noch im Auswahlmodus noch mit ihrem Ordner löschen, und nach dem Löschen der
offenen Seite springt die Leinwand auf sie. Ein Ordner, der nur wie eine Sprache heisst (`en/index.astro`), bedient
die Wurzel nicht und ist keine Startseite. `isHomePage(name, pages)` braucht deshalb die Seitenliste.

**Neue Seiten und Ordner** landen auf einer Website mit genau einem Sprach-Parameter-Ordner standardmässig in diesem
Ordner (`newPageFolder`), damit sie wie die Seiten daneben in allen Sprachen existieren. Das Fenster „Neue Seite“ zeigt
dann das Feld „Sprachen“ mit „In allen Sprachen“ (Vorgabe) und „Nur an der Wurzel, in einer Sprache“; ein getippter
Unterordner (`blog/post-1`) kommt in den gewählten Ort. Weil eine Seite unter `[...lang]/` eine dynamische Route ist,
schreibt Stacki ihr das nötige `getStaticPaths` aus `astro.config` → `i18n` in den Kopf
(`electron/project/localePagePaths.ts`): die Primärsprache ohne Wert (Wurzel), jede weitere mit ihrem Ordner; mit
`prefixDefaultLocale: true` alle mit Ordner. Bei `[lang]` (genau ein Segment) ohne lesbare Sprachen wird die Seite
nicht angelegt und der Grund gemeldet. Die Seite ist danach leer wie jede neue Seite: Sprachlogik der Website
(eigene Helfer, übersetzte Navigation) trägt der Nutzer wie bei seinen anderen Seiten nach. Ein Ordner, der nur wie
eine Sprache heisst (`en/`), ist nie Vorgabe. Seitenvorlagen (`+` → Vorlage) fragen ihre Route weiterhin selbst ab.

**Ein Speicher für alle Listen.** `src/lib/pageNamingStore.ts` hält die Namen und die Sprachordner des offenen Projekts.
Gefüllt von `usePageNamesSource` (liest `pages.json` beim Öffnen, nach Umbenennen und bei Rückkehr ins Fenster; das
Seiten-Panel meldet jede Änderung sofort) und von `setCanvasSite` (Sprachen aus der Config). Komponenten lesen mit
`usePageNaming()`, reine Funktionen bekommen den Wert als Parameter (`pageDisplayLabel(page, translate, naming)`).

**Offen / bewusst nicht in diesem Schritt:**
- Startseiten-Tausch („Diese Seite zur Startseite machen“) gibt es nicht, wenn die Startseite im Sprach-Parameter-Ordner
  liegt: Der Tausch schreibt Links nach Route um, und dort hat jede Seite eine Adresse pro Sprache, die nur der Code der
  Website kennt. Statt halb umzuschreiben, sagt der Knopf warum nicht (`language-home`).
- Studio zeigt die Namen (Seiten und Ordner), blendet Sprachordner aber nicht aus und hat kein Namensfeld.
- Die Sitemap benennt eine Ordnerzeile nach dem Namen des Seitenordners an dieser Adresse (`blog/` → `/blog`); ein
  Ordner mit Parameter im Pfad steht für keine einzelne Adresse und behält den Namen aus der Adresse.
- Im Seiten-Panel findet die Suche eine Seite weiterhin auch über ihren echten Pfad (`[...lang]/about.astro`).
- Ein Name ist einer für alle Sprachen (nicht pro Sprache übersetzbar).

## Entwurf: Seiten-Abschnitte und Seitenmenü

**Ziel.** Das Seiten-Panel und das Seitenmenü der Titelleiste sehen aus und arbeiten wie in Webflow.

**Abschnitte** (`src/features/pages/pageSections.ts`, `pageSectionOf`), im Panel aufklappbar, im Menü als Zwischentitel:

| Abschnitt | Was | Beispiel |
|---|---|---|
| Seiten | alles, was jemand einzeln geschrieben hat, mit Ordnern, Reihenfolge aus `pages.json`, Drag & Drop | `[...lang]/about.astro`, `kit.astro` |
| CMS-Sammlungsseiten | jede Seite mit einem Parameter **ausser** dem Sprachordner; lila, CMS-Icon, Name „<Ordner>-Vorlage“ | `[...lang]/apartment/[slug].astro` → „Apartment-Vorlage“ |
| Hilfsseiten | oberste Ebene (nach dem Sprachordner): `404`, `500` (jeder Statuscode 4xx/5xx), `password`, `offline`, `maintenance`, `unauthorized` | `404.astro` |

- Der Sprachordner (`[...lang]`, `[lang]`, `[locale]`, `en` …) zählt nicht als Parameter. Vorher war **jede** Seite
  unter `[...lang]/` lila (`isCollectionRoute` sah nur die Klammer); `isCollectionRoute` bleibt für Studio unverändert.
- Ein Ordner, der nur Vorlagen/Hilfsseiten enthält (`apartment/`, `legal/`, `[bereich]/`), erscheint nicht unter
  „Seiten“. Vorlagen und Hilfsseiten stehen flach, nach Namen sortiert, ohne Ziehen zum Umsortieren.
- Ein Ordner erscheint nur, wenn er selbst oder ein Ordner darin eine Seite enthält, die das Panel unter „Seiten“
  zeigt (2026-12-20). Leere Ordner und Ordner nur mit Endpunkten (ODA: `api/anmeldung.ts`, `images/[datei].avif.ts`;
  der Scan listet sie als Ordner, nie als Seiten) sind ausgeblendet, in jeder Tiefe und auch unter dem Sprachordner.
  Ausnahme: ein Ordner, den man **in dieser Sitzung im Panel** angelegt hat, bleibt sichtbar, solange er leer ist
  (auch nach dem Umbenennen oder Verschieben per Ziehen), damit man ihn benennen und füllen kann (`pagesSectionTree(tree, naming, made)`,
  `made` in `usePagesPanel`). Nur die Anzeige ändert sich: Verschieben, Umbenennen, Haken und Reihenfolge arbeiten
  weiter mit dem ganzen Baum. Tests: `pageSections.test.js`, `newPageLanguages.test.js` (Panel in jsdom).
- Keine Adresszeile unter Seiten- und Ordnernamen; die Adresse ist der Tooltip der Zeile und steht in den
  Seiteneinstellungen. In den Suchergebnissen des Panels bleibt der Pfad (er zeigt, wo die Suche getroffen hat).
- Auswahlmodus: Vorlagen und Hilfsseiten lassen sich in ihren Abschnitten ankreuzen; „Alles auswählen“ und
  Shift-Bereich laufen über die Zeilen aller offenen Abschnitte, in Anzeigereihenfolge. Ankreuzbar ist nur, was
  gezeichnet ist (`buildSectionedSelectionIndex`): Ein Ordner-Haken umfasst nur die Seiten unter seiner Zeile; ein
  Ordner, der zusätzlich Vorlagen/Hilfsseiten enthält, ist gesperrt (Tooltip erklärt es), seine Seiten werden einzeln
  angekreuzt und einzeln gelöscht. Zuklappen eines Abschnitts entfernt dessen Haken.
- Umsortieren unter „Seiten“ behält die `pages.json`-Einträge der nicht gezeigten Geschwister (Vorlagen,
  Hilfsseiten, Vorlagen-Ordner) hinter den verschobenen (`reorderPageEntries(…, level)`).

**Seitenmenü der Titelleiste** (`src/features/pages/PageSwitcher.tsx`):
- Kopf „Aktuelle Seite“ mit Name und Zahnrad. Das Zahnrad öffnet die Seiteneinstellungen im Seiten-Panel
  (`src/lib/pageSettingsRequest.ts`: Anfrage wartet, bis das Panel sie nimmt; die Titelleiste schaltet auf „Seiten“).
- Suche, dann die drei Abschnitte wie im Panel, ohne Adressspalte (Adresse als Tooltip). Startseite mit Haus.
- Ist die offene Seite eine Vorlage mit Einträgen, öffnet das Menü auf deren **Einträgen** (Kopf: Zurück + Vorlagenname,
  Suche „Einträge suchen …“); „Zurück“ zeigt die Seiten. Ein Klick auf die offene Vorlage in der Seitenliste öffnet
  wieder die Einträge. Der Knopf zeigt „Apartment-Vorlage / Oda Deluxe Suite“.
- **Namen der Einträge** (`src/features/pages/templateItems.ts`): Titel aus den Props von `getStaticPaths`
  (`title`, `name`, `data.title`, eine Ebene tief), sonst die Parameter ohne Sprache lesbar gemacht
  (`oda-deluxe-suite` → „Oda Deluxe Suite“), sonst wie bisher. Gezeigt werden nur die Einträge der Sprache, die die
  Leinwand zeigt (die des aktuellen Eintrags); die Sprache wechselt der Sprachumschalter.
- Der bisherige Eintrags-Picker neben der Adresse (`DynamicPicker`) bleibt und nutzt dieselben Namen und dieselbe
  Sprachfilterung.

**Offen:**
- „Statische Seitenvorlagen“ (Webflow) gibt es noch nicht: Eine Seite wie `[...lang]/[seite].astro`, die über
  `getStaticPaths` nur einen übersetzten Slug pro Sprache baut („aktivitaeten“/„activities“), ist eigentlich eine
  normale Seite, steht aber als „Seite-Vorlage“ unter CMS. Erkennen ginge nur über die gelesenen Einträge
  (ein Eintrag pro Sprache) oder eine Angabe in `pages.json`.
- Ein Eintrag ohne Titel in den Props heisst nach dem Slug („Oda Deluxe Suite“, nicht „ODA Deluxe Suite“). Für echte
  Titel müsste die Website sie in `getStaticPaths` als Prop mitgeben oder Stacki den Titel aus Sanity lesen.
- Studio (`PageFileList`) hat noch keine Abschnitte.

## Sprachumschalter: Routen mit Sprach-Parameter

**Fehler.** Auf `/en` „Deutsch“ wählen meldete „Diese Seite gibt es unter / nicht auf Deutsch“ und blieb auf Englisch.
Ursache: `/` ist ein Eintrag von `/[...lang]` mit leerem Parameter, und der Musterabgleich verlangte für einen
Rest-Parameter mindestens ein Segment und liess ihn nur am Ende zu. Damit passte auch `/about` nicht auf
`/[...lang]/about`.

**Jetzt** (`src/lib/routePattern.ts`, `routeFitsPattern`): `[name]` nimmt genau ein Segment, `[...name]` keines, eines
oder mehrere, an jeder Stelle, wie Astro. Sind die Sprachen der Website bekannt, nimmt ein Sprach-Parameter nur einen
Sprachordner, und der Rest-Parameter nimmt ihn immer, wenn die Adresse mit einem beginnt: `/en` ist die Startseite auf
Englisch und nicht die Seite „en“ von `/[...lang]/[seite]`. `canvasLandingFor` wählt unter mehreren passenden Vorlagen
die genaueste (weniger Rest-Parameter, dann mehr ausgeschriebene Segmente). Das Link-Feld nutzt denselben Abgleich
(`isTemplateAddress`), listet also auch `/about` und `/en/about` als Einträge von `/[...lang]/about`.

**Gibt es die Seite?** (`localeSwitchOf` in `src/app/model/previewPage.ts`, `switchCanvasLocale` in der neuen Datei
`src/app/shell/localeSwitch.ts`): eigene Seite → öffnen; die Vorlage auf der Leinwand →
öffnen, wenn ihre Einträge die Adresse nennen, sonst Hinweis; eine andere Vorlage → erst ihre Einträge lesen
(`page:dynamicPaths`), weil ein Muster auch Adressen trifft, die die Website nicht baut (`/en/kit`). Kommt die Antwort,
zählt nur die zuletzt gewählte Sprache. Der Hinweis nennt keine Route mehr: „Diese Seite gibt es auf Deutsch nicht.“

**Nebenwirkung für Links auf der Leinwand** (`followCanvasRoute` nutzt denselben Abgleich): Eine Adresse, die auf eine
Vorlage passt, öffnet diese Vorlage an dieser Adresse, auch wenn die Website sie nicht baut (dann zeigt die Leinwand
die 404 der Website). Früher passten solche Adressen bei Websites mit `[...lang]/` auf gar nichts, und die Leinwand
sprang auf die offene Seite zurück.

**Grenze.** Der Umschalter sucht dieselbe Adresse in der anderen Sprache. Übersetzte Slugs (`/apartment/eins` ↔
`/en/apartment/one`) findet er nicht; dafür müsste er wissen, welche Einträge zusammengehören.

## Entwurf: Listenzeilen mit Bild

**Ziel.** Eine Liste wie eine Galerie (`gallery: [mediaBlock]`) zeigt zugeklappt in jeder Zeile das Bild und einen
lesbaren Titel, wie Sanity Studio, statt fünfmal „Bild“ ohne Bild.

- **Bild:** `preview.select.media` des Typs wird gelesen (`RemoteRowPreview.media`, `electron/content/sanitySchema.ts`).
  Die Zeile zeigt das Bild, auf das der Pfad zeigt (ein Bildfeld `{ asset: { _ref } }` oder direkt ein `_ref`); eine
  Liste aus Bildern mit eigenen Feldern zeigt das Bild jedes Eintrags. Adresse: die, die das Laden des Dokuments für
  das Asset gefunden hat, sonst gebaut aus der Asset-ID (`image-<id>-<w>x<h>-<ext>`) und Projekt/Datensatz eines
  anderen Bilds desselben Dokuments (`https://cdn.sanity.io/images/<projekt>/<datensatz>/<id>-<w>x<h>.<ext>`).
  Gezeigt in 64 px (`w=64&h=64&fit=crop&auto=format`, dieselbe Grösse wie Verweis-Bilder), `loading="lazy"`.
  Nur Bild-Assets; eine Datei oder ein Pfad durch einen Verweis auf ein anderes Dokument fragt nichts an.
  (`src/features/cms/remoteRowMedia.ts`)
- **Titel:** Hat der Typ einen `preview` mit `title` oder `media`, gilt die Reihenfolge: Vorschau-Titel (auch
  `alt.0.value` in der Primärsprache) → `caption` → Dateiname des Bilds (`originalFilename`) → Typname.
  Der Untertitel ist die Vorschau-Zeile ohne Wiederholung des Titels.
- **Einzelnes Bildfeld:** war schon immer als Bild-Kachel sichtbar (kein Zuklappen im CMS-Panel); keine Änderung.

## Entwurf: Bilder in Listen und Objekt-Props

**Ziel.** Ein Bildfeld in einer Listenzeile (`slides?: { image: ImageMetadata; alt: string }[]`, geschrieben als
`slides={[{ image: hero1, alt: … }, …]}` mit den Importen oben) oder in einem Objekt-Prop (`scene={{ src: hero }}`)
nimmt eine Datei genau wie ein einzelnes `ImageMetadata`-Prop: vorhandenes Asset, einzelne Datei oder Bild-Stapel (der
Picker gibt beim zugeklappten Stapel den Stellvertreter), oder neu hochladen (im Assets-Panel). Vorher lehnte die Liste
jede Datei aus `src/` ab („A list item’s image is a URL“); der einzige Weg war Code.

- **`public/`** bleibt eine Adresse (`"/images/a.jpg"`), die die Liste selbst schreibt (wie bisher).
- **`src/`**: Die Liste gibt dem Host ein Ziel (`src/features/props/itemAssetTarget.ts`): `base` = das Literal, wie die
  Liste es jetzt schreiben würde (mit einer neuen, noch nicht hinzugefügten Zeile am Ende oder den Standard-Zeilen der
  Komponente), `path` = `[index, "feld"]`, tiefer für verschachtelte Listen/Gruppen, bei einem Objekt-Prop ab dessen
  Feldern (`["src"]`). Der Host (`app.setItemAssetProp`, Kern `src/app/model/itemAssetPick.ts`) schreibt Literal und
  Import als **einen** Undo-Schritt, wie `app.setAssetProp`:
  - Import wiederverwenden, wenn die Seite die Datei schon (als Default-Import, gleicher Pfad) importiert.
  - Neuer Import heisst nach der Datei (`assetBindingName`), frei von **allen** Namen, die das Frontmatter deklariert
    oder importiert (`const terrasse` → `terrasse2`). Einzelne Props prüfen nur die Importe; hier strenger, weil ein
    Zusammenstoss mit einer `const` die Seite bricht.
  - Ein Import, auf den nach dem Ersetzen nichts mehr zeigt, wird entfernt (`withPrunedImports`, wie bei einem einzelnen
    Prop): nur Bild-/Komponenten-Importe und nur, wenn kein Tag, Prop oder Code den Namen als ganzes Wort nennt. Folge:
    Auf der ODA-Startseite bleibt `hero2` importiert, solange `txt("alt.hero2")` das Wort enthält (bewusst lose Prüfung
    des Originals: lieber ein überflüssiger Import als ein fehlender).
  - Form: `hero` für ein Feld, dessen Typ kein `string` ist (`ImageMetadata`), `hero.src` für `string`; ohne
    deklarierten Typ wie das, was das Feld schon hält, leer `hero.src` (`itemAssetReference`).
  - Eine neue Zeile, in der zuerst ein Bild gewählt wird, wird damit hinzugefügt; das Fenster schliesst sich (die
    neue Zeile öffnet man wie jede andere), damit sie nicht doppelt hinzukommt und nichts hängt, falls der Host ablehnt.
  - Der Host merkt sich den Wert des Props beim Wählen und schreibt nicht, wenn sich das Prop bis nach dem Auflösen
    des Import-Pfads geändert hat (`propSnapshot`). Jede abgelehnte Wahl (Prop geändert, Literal ist Code, Seite nicht
    bearbeitbar) meldet „Das Bild konnte nicht in diese Liste geschrieben werden …“ (`props.list.imageNotWritten`).
- **Typ statt Namensraten:** `shapeFieldOf` (`shared/properties/propModelSchema.ts`) gibt einem `ImageMetadata`-Feld
  zusätzlich `format: "image"`; `type` bleibt `other`. So ist `backdrop: ImageMetadata` ein Bildfeld, obwohl der Name
  nichts sagt. Der Namens-Fallback (`image`, `src`, `photo` …) bleibt für Felder ohne Format.
- **Vorschaubild:** Eine Liste aus Objekten mit Bildfeld (deklariert, sonst nach dem Namen) zeigt in jeder Zeile das
  Bild (`RowImage` = dieselbe `RowThumb` wie die gemischten Listen; Import wird über `resolveSourcePath` aufgelöst).
- **Nicht gebaut:** Leinwand-Rahmen (Bearbeiten in der Vorschau) und Daten-Dateien von Schleifen nehmen weiter nur
  `public/` (dort gibt es kein Frontmatter); eine Liste aus reinen Bildern (`ImageMetadata[]`) ohne Objekt ebenfalls.

**Tests:** `test/renderer/props/itemAssetPick.test.ts` (ODA-ähnliche Seite: Bild 2 durch ein importiertes ersetzen,
dann durch ein neues; Namen ohne Zusammenstoss; Import wiederverwendet; alter Import entfernt bzw. behalten, wenn noch
genannt; ein Gesture; Literal-Umschreibung inkl. verschachtelt/Objekt/ungültig; Typ → Bildfeld und Form),
`test/renderer/props/listImagePick.test.js` (jsdom: Vorschaubilder, Wahl über den echten Picker-Weg geht an den Host,
`public/` schreibt die Liste, ohne Host keine Änderung).

## Entwurf: Variablen als Collections

**Ziel.** Das Variablen-Panel zeigt die Token-Dateien einer Website wie Webflow seine Variablen-Collections: lesbare
Namen in gewollter Reihenfolge, Modi und Breakpoints als Spalten, Hilfsvariablen einzelner Elemente aus dem Weg.
Gelesen wird nur, was die Website schreibt; Stacki schreibt keine `@collection`-Kommentare.

- **Name und Reihenfolge** (`electron/project/cssVarCollections.ts`, `collectionOf`): Kommentare vor der ersten Regel
  einer Datei. `@collection Primitives` gibt den Namen, `@order 1` die Reihenfolge; ersatzweise eine erste Zeile
  „Collection: X“; sonst der Dateiname in Wörtern (`rec-sections.css` → „Rec sections“, `baseStyles.css` →
  „Base Styles“). Dateien mit `@order` stehen vorne, nach der Zahl; die übrigen behalten ihre Reihenfolge. Zwei
  gleiche Namen bekommen ihren Ordner dahinter („Theme (tokens)“). Astro-`<style>`-Blöcke heissen weiter nach ihrem
  Pfad. Der Dateiname bleibt im Tooltip (`rel`).
- **Modi** (`modeLabels`): Spalten heissen nach dem Wort, das Klasse oder Attribut des Modus nennt; gemeinsame
  Anfangswörter fallen weg (`.color-mode-base`/`.color-mode-dark` → „Base“/„Dark“, `.theme-light` → „Light“,
  `[data-theme="dark"]` → „Dark“); `:root` ohne eigene Klasse heisst „Base“. Ohne lesbares Wort bleiben die alten
  Namen. Der Gruppenname bleibt der gemeinsame Teil („Color mode“).
- **Kommentar-Gruppen in Modus-Tabellen** (`modeSections`): Haben die Regeln Kommentar-Überschriften, werden sie wie
  in einer Ein-Regel-Datei zu Abschnitten, über alle Modi nach Titel zusammengeführt. Sie sind nur Anzeige (keine
  Umbenennung über das Panel, weil derselbe Kommentar in mehreren Regeln steht). Ohne Überschriften wie bisher
  Abschnitte nach gemeinsamem Präfix.
- **Breakpoints** (`breakpointOf`, `withBreakpoints` in `cssVarModel.ts`): Eine Regel in genau einer
  `@media (max-width|min-width: N)`-Abfrage, die nur Namen einer Ein-Regel-Gruppe mit gleichem Selektor neu setzt,
  wird deren Spalte: „Base“, dann `min-width` breit zuerst („≥ 1280px“), dann „Tablet“ (< 992 px), „Mobile landscape“
  (< 768), „Mobile“ (< 480), andere Breiten als „≤ N px“. Die drei Webflow-Namen sind übersetzt
  (`variables.breakpoint.*`). Spalten-ID ist die `@media`-Zeile (eindeutig in der Datei). Eine Breakpoint-Zelle trägt
  `breakpoint`; „Neue Variable“ und Zeilen-Verschieben lassen sie aus (der Server findet eine Deklaration über den
  Selektor, die Basis-Regel hat denselben). Andere Abfragen (`prefers-*`, Bereiche, verschachtelt) und Regeln mit
  einem Namen, den die Basis nicht hat oder in einer Familien-Tabelle zeigt, bleiben eigene Gruppen.
- **Lokale Variablen** (`isLocalRule`, `src/features/variables/localVariables.ts`): Eine Gruppe ist lokal, wenn keine
  ihrer Regeln `:root`/`html`/`body`/`:host`/`*` oder ein Modus ist (einzelne Klasse/Attribut mit
  theme/mode/scheme/dark/light, auch `:root[data-theme=…]`). Lokale Gruppen sind ausgeblendet, bis der Augen-Knopf
  „Lokale Variablen anzeigen“ im Panel-Kopf an ist (pro Projekt gemerkt, lokaler Speicher). Eine Datei nur aus lokalen
  Gruppen verschwindet so lange aus der Liste; Zähler zählen nur Gezeigtes; Auswahl-Indizes bleiben die der Datei.
  Astro-`<style>`-Blöcke sind nie lokal: sie erscheinen ohnehin nur dort, wo sie gelten (`variablePlace.ts`).

**Bewusst nicht in diesem Schritt:** Die Variablen-Auswahl im Style-Panel gruppiert weiter nach Dateiname
(`panelVariableList.ts`); eine Regel, die einen Modus nur teilweise überschreibt (`:root[data-theme="dark"] { --border }`
neben der Dark-Spalte), bleibt eine eigene Gruppe; Breakpoints für Modus-Gruppen (Dark × Tablet) gibt es nicht.

## Entwurf: Bild-Stapel und Hochladen mit Größen

**Ziel.** Größenvarianten eines Bildes (`hero-400.avif`, `hero-800.avif`, `hero-1600.avif`, `hero.jpg`) sind im
Assets-Panel **eine** Kachel/Zeile mit Zähler, wie ein Stapel in Lightroom; Hochladen fragt nach Breiten, Format und
Qualität und legt die Dateien so an, dass sie als Stapel erscheinen. Für alle Websites, nichts Seitenspezifisches.

- **Namen lesen** (`shared/properties/imageVariants.ts`, `parseVariantName`): `name-800w.ext` (Breite, ausdrücklich),
  `name@2x.ext`/`name@1.5x.ext` (Dichte), `name-800.ext`/`name_800.ext` (Breite, „nackte“ Zahl); ohne Endung ist es das
  Original. Bilder: PNG, JPEG, WebP, AVIF, GIF, TIFF, SVG. Eine nackte Zahl ist das schwächste Zeichen (Kameranamen
  `IMG_1234.jpg`, Jahre `team-2024.jpg`), daher gilt sie nur als Breite, wenn sie 16 bis 16384 ist **und kein Jahr**
  (vier Ziffern 1900–2100).
- **Regel für Stapel aus nackten Zahlen** (`looksLikeWidths` in `assetStacks.ts`): Eine Gruppe zählt als Stapel, sobald
  ein Original, ein `-800w` oder ein `@2x` dabei ist. Besteht sie nur aus nackten Zahlen ohne Original, muss jede Zahl
  eine runde Breite sein (Vielfaches von 8 oder 10: 400, 768, 1080, 1920). So bleiben `IMG_1234`/`IMG_1235` (und jede
  Folge aufeinanderfolgender Zahlen) einzelne Dateien. Restrisiko: `IMG_1240`/`IMG_1280` stapeln sich; dafür gibt es beim
  Ersetzen die Seitenverhältnis-Prüfung unten.
- **Stapel** (`src/features/assets/assetStacks.ts`): gleicher Ordner + gleicher Grundname (Gross-/Kleinschreibung egal),
  mindestens zwei Dateien. Stellvertreter („head“): das Original (bei mehreren Formaten das grössere), sonst die
  breiteste Variante. Auswahl, Ziehen auf die Leinwand, Link kopieren, Picker usw. auf einem zugeklappten Stapel nutzen
  den Stellvertreter. Gruppiert wird die schon gefilterte und sortierte Liste: Eine Suche findet weiterhin eine einzelne
  Variante (dann allein gezeigt); der Stapel steht dort, wo sein Stellvertreter einsortiert ist.
- **Anzeige** (`AssetStackMarks.tsx`, `assetStacks.css`): Zähler mit Pfeil oben links auf dem Vorschaubild; Klick klappt
  auf, die Varianten stehen direkt hinter dem Stellvertreter (grösste zuerst), mit Grösse `800w`/`@2x`/„Original“; Format
  steht in der Endung, Pixel und Bytes in der Listenansicht. Offene Stapel haben eine weiche Akzentfläche. Schalter
  „Größenvarianten gruppieren“ im Ansichtsmenü der Fusszeile, Standard an, pro Projekt gemerkt
  (`assetViewPreferences.ts`, Feld `groupVariants`; ältere Einträge ohne das Feld behalten Ansicht und Sortierung).
- **Ersetzen im Stapel** (`replaceWithStackChoice` in `AssetsPanel.tsx`): Die Frage „Nur diese Datei ersetzen“ /
  „Ganzen Stapel ersetzen“ kommt nur, wenn **alle** Dateien des Stapels kodierbar sind (PNG, JPEG, WebP, AVIF) und
  **dasselbe Seitenverhältnis** haben (`sameAspectRatio`: Höhe höchstens 2 % bzw. 1,5 px neben der erwarteten; Pixel aus
  dem Datei-Kopf, `imageSizeOf` liest dafür jetzt auch AVIF). Ist eine Grösse unbekannt, wird nicht gefragt, nur die
  eine Datei ersetzt. Voreinstellung ist „Nur diese Datei“; der Dialog nennt alle Dateien, die überschrieben würden. Die
  Mitglieder kommen aus der **ungefilterten** Ordnerliste (`folderStackOf`), nicht aus der Such-/Filteransicht.
  Ganzer Stapel (`assets:replaceStack`, `electron/project/imageVariants.ts`): neues Bild wählen; main prüft das
  Seitenverhältnis noch einmal mit sharp; jede Datei wird in ihrer **jetzigen Breite** und im **Format ihrer Endung**
  neu erzeugt, unter demselben Namen. Ein kleineres neues Bild wird dafür vergrössert (die Breite im Namen muss stimmen,
  `srcset`). Erst werden alle Dateien geprüft und kodiert, dann je über eine eigene Temp-Datei (pid, Zähler, Zufall)
  ersetzt; eine misslungene Temp-Datei wird entfernt. Bricht das Ersetzen mittendrin ab, sagt die Meldung, wie viele
  Dateien schon neu sind, und das Panel lädt trotzdem neu. Qualität: AVIF 62, WebP 75, JPEG 80, PNG verlustfrei.
- **Hochladen mit Größen** (`AssetUploadDialog` in `AssetCompressionDialog.tsx`, `AssetUploadFlow.tsx`,
  `assets:pickFiles`/`assets:importVariants`): Sind beim Hochladen (Knopf oder Ablegen vom Rechner) Rasterbilder dabei,
  fragt der Dialog nach Breiten (400/800/1200/1600/2400 und eigene), Format (AVIF/WebP/JPEG/Format behalten), Qualität
  (Regler, beim Formatwechsel AVIF 62, WebP 75, JPEG 80) und „Originaldatei zusätzlich behalten“. Ausgabe
  `<name>-<breite>.<ext>` (`planVariantOutputs`); ein schon vorhandenes Grössen-Suffix im Quellnamen wird ersetzt
  (`hero-1600.jpg` → `hero-800.avif`), eine nackte Zahl aber nur, wenn das Bild wirklich so breit ist (`IMG_1234.jpg` →
  `IMG_1234-800.avif`, damit zwei Fotos nie denselben Namen bekommen). Nur Breiten ≤ Bildbreite; ist keine gewählte Breite klein genug, einmal in der
  eigenen Breite. Vorhandene Namen werden nie überschrieben (gezählt und gemeldet). Jede Quelle ganz
  oder gar nicht: Scheitert eine Grösse, werden die in diesem Aufruf schon geschriebenen Dateien der Quelle wieder
  entfernt; ein Schreibfehler betrifft nur diese Quelle, der Rest läuft weiter. Andere Dateien werden unverändert
  kopiert. „Format behalten“: PNG bleibt verlustfrei PNG, TIFF wird JPEG. Die letzte Wahl wird pro Projekt gemerkt
  (`assetUploadPreferences.ts`, lokaler Speicher). Kodiert mit `sharp` (war schon da, `imageEncoder.ts`).
- **Studio:** hat keinen Encoder (`canConvertAssets = false`): Hochladen kopiert wie bisher, Ersetzen ersetzt nur die
  Datei; Stapel werden angezeigt.

**Bewusst offen:** Erneutes Hochladen desselben Bildes lässt alte Grössen stehen: Namen, die es schon gibt, werden
übersprungen (also bleibt dort das alte Bild), und Breiten, die diesmal nicht gewählt sind, bleiben ebenfalls. Ein
neues Bild für einen bestehenden Stapel gehört über „Ersetzen → Ganzen Stapel ersetzen“. Im Picker öffnet sich ein
zugeklappter Stapel, wenn die gewählte Datei darin verborgen ist. Im Auswahlmodus (Mehrfachauswahl) ist ein zugeklappter Stapel nur sein Stellvertreter (Löschen
löscht nicht den ganzen Stapel). Kein Tastenkürzel zum Auf-/Zuklappen (der Zähler ist ein eigener Knopf in der
Tab-Reihenfolge).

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
| `pageDisplayLabel(page, translate, naming)`: dritter Parameter Pflicht; der Name kommt nie mehr aus `title` | `src/lib/pageName.ts` und alle Aufrufer (Seiten, Link-Feld, Sitemap, Titelleiste, Pins, Studio) | Seitenname unabhängig vom SEO-Titel. |
| Seitenmenü und Seiten-Panel: Abschnitte, keine Adresszeile, Vorlage = Parameter ausser dem Sprachordner; Tests lesen die Adresse jetzt als Tooltip (`pageOrder.test.js`, `pageSwitcher.test.js`), `dropdown.test.js` gibt dem Picker ein Muster | `PageSwitcher.tsx`, `PageTreeView.tsx`, `PagesPanel.tsx`, `usePageSelection.ts` (zwei optionale Eingaben) | Webflow-Seitenpanel |
| `reorderPageEntries(order, siblings, move, level = siblings)`: optionaler vierter Parameter | `shared/properties/pageOrder.ts`, `usePageOrderDrag.ts`, `PageOrderGap.tsx` | Nicht gezeigte Geschwister behalten ihren Platz |
| `features/pages` darf `features/props/linkEntries` importieren | `eslint.config.mjs` (`featureEdges.pages`) | Eintragsnamen wie im Link-Feld |
| Seiten ohne Namen heissen nach der Datei mit Grossbuchstaben („About“ statt „about“); `[slug].astro` an der Wurzel heisst „Slug Template“ statt „Page Template“; `blog/index.astro` heisst „Blog“ statt „index“ | `pageDefaultLabel` | Saubere Namen ohne SEO-Titel. |
| Tests auf die neuen Namen umgestellt | `test/renderer/pages/pageTitles.test.js`, `pageSwitcher`, `pageSelectMode`, `pageSettingsDialog`, `pageRenameDialog`, `test/renderer/props/linkPagePicker.test.js`, `test/renderer/sitemap/sitemapDesign.test.ts`, `studio/test/pageTitles.test.ts` | Folge der zwei Zeilen darüber. |
| `PageOrder` hat optional `names`; `PageOrderController.save` antwortet `Promise<boolean>`; `reorderPageEntries` ordnet auch eine Ebene, deren Zeilen in zwei Ordnern liegen (die Prüfung „alle im selben Ordner“ ist weg) | `shared/properties/pageOrder.ts`, `src/features/pages/pageOrderPersistence.ts` | Namen in `pages.json`; unsichtbarer Sprachordner. |
| `usePageOrderDrag` braucht `levelOf`; `usePageSelection` braucht `hidden`; `PageTreeView` braucht `naming` und `hidden`; `PagesPanel.renderPageSettings(page, close, name)` | `src/features/pages/*` | Unsichtbarer Sprachordner; Namensfeld. |
| `routeMatchesTemplate` ist entfernt; `isTemplateAddress` und `canvasLandingFor` nutzen `routeFitsPattern` (Rest-Parameter überall, auch leer; Schrägstrich am Ende egal) | `src/features/props/linkType.ts`, `src/app/model/previewPage.ts`, Test `test/renderer/props/linkEntries.test.js` | Sprachumschalter-Fehler; `/posts/a/` gilt jetzt als Adresse von `/posts/[slug]`. |
| `shell.localeSwitcher.noPage` hat keinen Platzhalter `{route}` mehr | 18 Kataloge `shell.ts` | Natürlicher Satz. |
| `pageFolderDisplayName('[bereich]')` ist „Bereich“ (Klammern weg), Unterstriche trennen Wörter | `src/lib/pageName.ts` | Lesbare Ordnernamen. |
| Neue Dateien in `studio/scripts/shared-source.json` | `src/lib/pageNamingStore.ts`, `src/lib/routePattern.ts`, `src/features/pages/PageNameField.tsx`, `shared/properties/localeParameter.ts` | Sonst baut Stacki Studio nicht. |
| Löschen (einzeln und mehrfach) schreibt `.stacki/pages.json`, wenn die gelöschte Seite oder der Ordner einen Namen hatte (`step.texts` ist dann nicht mehr leer) | `electron/handlers/pageSettingsPlan.ts` (`planRemove`, `forgottenNames`), `pageBulkRemovePlan.ts` | Kein geerbter Name für eine neue Seite am selben Pfad. |
| `PageFacts` hat `folders`; `pageFacts` braucht `naming` | `src/features/sitemap/sitemapFacts.ts`, `PageRows.tsx` | Ordnernamen in der Sitemap. |
| `isHomePage(name, pages)` braucht die Seitenliste; `homePagesOf` kennt die Index-Seite im Sprach-Parameter-Ordner; neue Ablehnung `language-home` beim Startseiten-Tausch | `shared/properties/pageSettings.ts` und Aufrufer (`PageSettingsDialog`, `PageTreeView` mit `homes`, `pageSelection`, `pageSettingsPlan`, `pageBulkRemovePlan`, Desktop-Hosts) | Startseite einer Website mit `[...lang]/`. |
| `PagesPanel.onCreateFolder(parent)` und `createPageFolder(parent)` nehmen den Zielordner; `NewPageModal` hat `languageFolder`; `page:create` schreibt `getStaticPaths` für Seiten unter dem Sprachordner; `newPageText` nimmt `frontmatter` | `src/features/pages/PagesPanel.tsx`, `PageDialogs.tsx`, `src/app/state/appPageOps.ts`, `electron/handlers/pageHandlers.ts`, `electron/documents/componentFile.ts` | Neue Seiten in allen Sprachen. |
| `siteSettingsOf` liest die Sprachen über `siteLanguagesOf` (Ergebnis unverändert) | `electron/handlers/pageSettingsPlan.ts` | Genaue Sprachliste für `getStaticPaths`. |
| `canvasSiteLocales` neu exportiert | `src/features/siteLocales/canvasLocales.ts` | Sprachen ohne Leinwand-Adresse lesen. |
| Schalter (boolean) heissen „Ja | Nein“ statt „True | False“, `show…`-Props „Sichtbar | Versteckt“ | `BooleanControl` in `src/features/props/PropControls.tsx`; Tests `defaultsPropLabels`, `spreadPanel`, `newPropListImagePicker`, `forwardedProps`, `ai/componentMentions` | Webflow-Wortlaut. Die Auswahl eines gebundenen Felds (`choices`) sagt weiter „True/False“. |
| Props einer Komponenten-Instanz heissen nach `@label`, sonst nach dem Code-Namen in Wörtern („Button Href“); Abschnitte nach `@group`; Link-Feld in Zeilen | `ElementSchemaFields` → neues `ComponentPropFields.tsx`, `PropFieldLabel.tsx`, `LinkField.tsx` (`layout`, `openIn`, `localized`, `fallbackPath`) | Webflow-Panel. Tests, die ein Feld über den Code-Namen suchen, finden es jetzt auch über `label[data-prop-name]` (`propInstanceUX`, `normalFieldMenu`, `propBoundsPreview`, `richPreviewRows`, `forwardedProps`, `computedDefaultPlaceholder`, `variantOptions`, `mixedListItems`, `listTranslationRows`, `spreadPanel`, `defaultsPropLabels`, `structure/dynamicBlockSettings`, `structure/dynamicFieldStates`). |
| `PropTags` hat `groups`, `label`, `labels`, `hidden`; `SETTING_TAG` und `settingTags.TAG_LINE` kennen `@label`, `@label:<sprache>`, `@group:<sprache>`, `@hidden` | `shared/properties/propTags.ts`, `src/features/componentProperties/settingTags.ts` | Neue Tags, aus dem Tooltip herausgehalten. Test `propertySettings` prüft „keine Art-Einstellungen“ jetzt ohne den neuen Block Beschriftung/Abschnitt. |
| `readsRequestLanguage(expression)` neu exportiert | `src/editor/translationText.ts` | Sprach-Prop aus der Anfrage verstecken. |
| `RemoteRowPreview` hat optional `media`; eine Listenzeile, deren Typ einen `preview` mit `title` oder `media` hat, heisst nach dem Vorschau-Titel (Kette bis zum Typnamen) statt nach dem Typnamen | `shared/properties/cmsRemoteSchema.ts`, `electron/content/sanitySchema.ts`, `src/features/cms/RemoteListEditor.tsx` (`previewedWords`) | Listenzeilen wie im Studio, mit Bild. |
| `FileModel` hat `title`/`order`, `Group` `local`, `Column`/`Cell` `breakpoint`; Dateien nach `@order` sortiert; Modus-Spalten heissen „Base/Dark/Light“ statt nach der Klasse | `electron/project/cssVarModel.ts`, `shared/ipc/ipcWire.ts`, `src/ipc/variablesBridge.ts` | Variablen als Collections. Tests `cssVars` („Light,Dark,Brand“), `varsView` („Name\|Light\|Dark“), `varsPanel`, `varsPanelTree`, `variablePlace` (Sammlungsnamen statt Dateinamen) angepasst. |
| `@media`-Breitenregeln einer Ein-Regel-Gruppe sind Spalten statt eigene Gruppen; `movesForDrop` und „Neue Variable“ lassen Breakpoint-Zellen/-Spalten aus | `withBreakpoints` in `cssVarModel.ts`, `src/features/variables/variableRows.ts`, `VariablesView.tsx` | Breakpoints wie Webflow. |
| `fileToOpen(files, selected, local = 'shown')` | `src/features/variables/VariablesPanel.tsx` | Lokale Variablen ausblendbar. |
| Neue Dateien in `studio/scripts/shared-source.json` | `src/features/cms/remoteRowMedia.ts`, `electron/project/cssVarCollections.ts`, `src/features/variables/localVariables.ts` | Sonst baut Stacki Studio nicht. |
| `AssetViewChoice` hat `groupVariants`; das Ansichtsmenü hat darunter einen Schalter; Test `assetOrder.test.js` erwartet das Feld | `src/features/assets/assetViewPreferences.ts`, `AssetFooter.tsx` (`viewEntries`) | Bild-Stapel ein/aus. |
| Hochladen (Knopf und Ablegen) geht über `AssetUploadFlow.tsx`: mit Bildern erst der Grössen-Dialog, dann `assets:importVariants` statt `assets:upload`/`assets:pickUpload`; `useDropInto` nimmt ein Optionsobjekt; `actions.replace(file, stack)` | `src/features/assets/AssetsPanel.tsx` | Hochladen mit Grössen, Ersetzen im Stapel. Ohne Encoder (Studio) und ohne `public/` wie bisher. |
| Neue IPC-Kanäle `assets:pickFiles`, `assets:importVariants`, `assets:replaceStack` (Payload, Ergebnis, Preload, Design-Modus-Liste, Testbeispiele) | `shared/ipc/ipcPayloads.ts`, `ipcResults.ts`, `preloadApi.ts`, `electron/preload/preloadBridge.ts`, `electron/lib/designMode/designFence.ts`, `electron/main.ts`, `test/shared/ipc/ipcPayloads.test.ts` | Rein additiv. |
| `imageSizeOf` liest auch AVIF (`avifImageSize`, erstes `ispe`) | `electron/project/assetFiles.ts` | Pixel für die Stapel-Prüfung und die Listenansicht. |
| `imageEncoder.ts` hat zusätzlich `readImageSize`, `readImageWidth` und `encodeVariant` | `electron/project/imageEncoder.ts` | Rein additiv; `encodeImage` unverändert. |
| Studio-Adapter hat Platzhalter `localFilePaths`, `pickAssetFiles`, `importImageVariants`, `replaceImageStack` | `studio/adapters/src/features/assets/assetPanelBridge.ts` | Gleiche Exporte wie Desktop. |
| `// same` an „Tablet“/„Mobile“ der Breakpoint-Namen (de, id, it, nl, pl, ptBR, tr, fr) | `shared/properties/i18n/messages/*/variables.ts` | `catalogParity` war seit dem Variablen-Commit rot. |
| Neue Dateien in `studio/scripts/shared-source.json` | `shared/ipc/assetVariants.ts`, `shared/properties/imageVariants.ts`, `src/features/assets/{AssetStackMarks.tsx,AssetUploadFlow.tsx,assetStacks.css,assetStacks.ts,assetUploadPreferences.ts}` | Sonst baut Stacki Studio nicht. |
| Eine Liste aus Zeichenketten, die am Ende wächst oder ein Element verliert, wird Element für Element geändert statt ganz ersetzt | `editAt` in `electron/project/astroConfig/configPaths.ts` ruft das neue `configListEdit.ts` | Mehrzeilige Listen (`locales`) behalten Layout und Kommentare. Jede andere Listenänderung wie bisher. |
| Neue Settings-Ansicht `languages` (nach Config, Recht `panel:config`, Kürzel ⌥⇧L) | `SETTINGS_VIEW_IDS`/`viewOfTarget` (`src/lib/settingsSections.ts`), `RAIL_SETTINGS_VIEWS`, `DEFAULT_RAIL_ORDER`, `RAIL_SHORTCUTS`, `settingsViewsOf`, `SETTINGS_VIEW_ICONS`, `ProjectSettingsPanel` (`renderLanguages`), `DesktopSettings`, `AppShell` | „Alle Sprachen verwalten“ öffnet sie statt Config. |
| `railActionOf` vergleicht Shift auch bei ⌥-Kürzeln (`⌥L` und `⌥⇧L` sind zwei Kürzel) | `src/app/railShortcuts.ts` | Kein ⌥-Buchstabe war mehr frei. Die Leinwand-Frames leiten ⌥⇧ nicht weiter (`frameDesign.ts` unverändert). |
| Tests auf die neue Ansicht umgestellt | `test/renderer/app/railSettings.test.js` (Kürzel-Tabelle, ⇧-Prüfung, Frame-Liste nur ⌥ ohne ⇧), `railReorder.test.js` (Settings-Liste endet mit `languages`, „von 11“), `projectSettings/settingsSections.test.js` | Folge der zwei Zeilen darüber. |
| Sprachumschalter eines CMS-Formulars nimmt eine Anfrage von aussen an | `src/features/cms/RemoteLanguageScope.tsx` (neues optionales Prop `document`, von `RemoteFieldList.tsx` gesetzt) liest `src/ui/cmsLanguageRequest.ts` | Ein Text aus „Sprachen“ öffnet das Dokument in der zu übersetzenden Sprache. |
| `prefixesDefault` heisst jetzt `prefixesDefaultLocale` und ist exportiert | `src/features/siteLocales/siteLocales.ts` | Die Sprachen-Tabelle braucht es. |
| Neue Dateien in `studio/scripts/shared-source.json` | 18 Kataloge `messages/<sprache>/languages.ts`, `src/ui/cmsLanguageRequest.ts` | Sonst baut Stacki Studio nicht. |
| Eine Datei aus `src/` für ein Bild in einer Liste oder einem Objekt-Prop geht an den Host statt abgelehnt zu werden; Listen aus Objekten mit Bildfeld zeigen ein Vorschaubild in jeder Zeile | `ItemFieldControl.pickAsset` und `ListRow` in `src/features/props/ListField.tsx`; neue optionale Props `onPickItemAsset` (ListField), `onPickAsset` (GroupFields), `AssetContext.onPickItemAsset`, `ElementPropsPanelProps.onSetItemAssetProp`, `useAssetProp` liefert zusätzlich `setItemAssetProp`; `PAGE_WRITERS` in `AppPanes.tsx` nennt es | Bilder in Listen. |
| Ein `ImageMetadata`-Feld einer Form trägt `format: "image"` | `shapeFieldOf` in `shared/properties/propModelSchema.ts` | Bildfeld nach Typ statt nach Namen. |
| Neue Datei in `studio/scripts/shared-source.json` | `src/features/props/itemAssetTarget.ts` | Sonst baut Stacki Studio nicht. |
| Neues Einstellungs-Panel `languages` in `SETTING_PANELS`, `SETTING_HOMES` (`astro:i18n.locales`, `astro:i18n.defaultLocale`) und `PANEL_EXPOSURES`; neu `CONFIG_SHOWS`/`isDrawnByConfig`; Config zeichnet, was `isDrawnByConfig` sagt (statt `isConfigHomed`); `CONFIG_EDITED_OPTIONS`; `ConfigOtherView` hat `languages`; `viewOfHome('languages')`; `shownHome` | `shared/properties/settingHomes.ts`, `shared/properties/configOptions/configSections.ts`, `src/features/configOptions/{configModel,configText,configDraft,ConfigRow}.ts(x)`, `src/lib/configOptionsHost.ts` | Ein Zuhause für die Sprachen. Tests `settingHomes` (Config-Exposition = `CONFIG_EDITED_OPTIONS`), `configModel` („every option is reachable“ zählt `isDrawnByConfig`), `configOptionsScreen` (Electron: Sprach-Picker in Config ersetzt durch Prüfung der lesenden Zeilen; nicht lokal ausgeführt) angepasst. |
| Sprachen-Panel fragt vor dem Hinzufügen; „keine Sprachen“ bietet „Primärsprache wählen“ statt „Config öffnen“; `languages.none` neu formuliert | `src/features/siteLocales/LanguagesPanel.tsx`, `languagesConfig.ts` (`withFirstLanguage`), 18 Kataloge `languages.ts`/`config.ts` | Hinweis auf Routen; erste Sprache, da Config sie nicht mehr ändert. |
| Leere Ordner und Ordner nur mit Endpunkten sind im Seiten-Panel ausgeblendet (vorher blieb ein leerer Ordner sichtbar); `pagesSectionTree(tree, naming, made = ∅)` hat einen dritten Parameter; Test „an empty folder stays in Pages“ ersetzt | `src/features/pages/pageSections.ts`, `PagesPanel.tsx` (`made`, `rename`, `PageEditingDialog.save`), `test/renderer/pages/pageSections.test.js` | Ordner ohne Seiten ausblenden. |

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
- Aufrufe, die eine Seite selbst innerhalb einer Schleife druckt, sind noch Code.
- Nur Desktop; Studio liest diese Texte noch nicht.

**Erweiterung 2026-12-20: Listen, `t(key, locale)`, Komponenten-Defaults, HTML.**

- **Zwei Argumente.** `t("key", locale)` zählt, wenn das zweite Argument die Sprache der Anfrage ist: `Astro.currentLocale`,
  `Astro.params.*`, ein Helfer mit der Anfrage (`getLocaleFromUrl(Astro.url)`) oder ein Alias davon. Ein Name aus
  `Astro.props` zählt auf der offenen Seite (Props der Route); in einer Komponente nur, wenn die Instanz das Prop weglässt
  und der Default aus der Anfrage kommt, oder wenn sie einen Wert der Anfrage weiterreicht (`locale={locale}`). Setzt die
  Instanz die Sprache fest (`locale="en"`), reicht sie etwas anderes weiter oder hat sie einen Spread, bleibt der Aufruf
  Code. Ein Literal, ein Import, eine Schleifenvariable, ein Aufruf mit einem Namen (`normalize(lang)`) und ein Name, den
  die Datei aufruft (`txt`), zählen nicht. Verkettungen (`t("a") + t("b")`) bleiben Code.
- **Listen und Objekte.** In `segments={[{ type: "text", value: txt("a") }, …]}` ist jedes Feld, das ein Aufruf ist, ein
  Übersetzungsfeld; die Zeile heisst wie ihr Text, eine Bildzeile wie ihr Alt-Text (auch aus `bild("x", txt("alt.x"))`),
  sonst wie die Datei im Code. Ein Aufruf in einem anderen Aufruf (`image={bild("x", txt("alt.x"))}`) bekommt unter dem
  Code ein Feld „Text in image“.
- **Komponenten-Defaults.** Setzt die Seite ein Prop nicht und ist der Default Code (`heading = t("x", locale)`,
  `cards = [t("a", locale), …]`), wird er in der Komponentendatei gelesen. Tippen ändert den Wörterbuch-Eintrag, nie die
  Komponente oder die Instanz; der Tooltip sagt „Gilt überall, wo dieser Text verwendet wird.“ Wer nur diese Instanz
  ändern will, setzt über `{}` einen eigenen Wert.
- **Leinwand.** Dieselben Texte sind per Doppelklick tippbar: Defaults, Listenelemente, die die Komponente per Position
  druckt (`set:html={cards[0]}`) oder in einer Schleife über die Liste (`segments.map(…)`, auch hinter einer Bedingung),
  und `set:html={txt("…")}` an einem Element. In einer Schleife fallen Elemente mit gleichem Wortlaut weg.
- **HTML im Eintrag.** `<br>`, `&nbsp;`, `<span class="…">` und andere Inline-Tags bleiben byte-genau stehen; getippt wird
  reiner Text (Zeilenumbruch = `<br>`). Enthält der Eintrag Block-Markup, Skripte, Bilder oder Kommentare, wird der Text
  nur lesend gezeigt, mit Hinweis auf die Datei. Reiner Text an einer HTML-Stelle wird escaped geschrieben.
- **Attribute an Elementen** (`alt={txt("…")}`, `set:html`) sind eigene Textfelder statt Code im Bereich „Attribute“.
- **Bewusst offen:** Der Helfer-Aufruf selbst (`bild("hero-2", …)`) bleibt als Code sichtbar. Ein einzelnes Textfeld kann
  nicht wissen, ob Wörter genau an einer Tag-Grenze innerhalb oder ausserhalb der Hervorhebung gemeint sind (Regel:
  zum angrenzenden Wort, sonst zur Seite ohne Leerzeichen, sonst davor); exakt geht es auf der Leinwand, Text für Text.
  Wörtliche Listenelemente der Seite sind auf der Leinwand nicht tippbar (nur im Panel). Studio liest all das nicht.
- Dateien: `src/editor/translationMarkup.ts`, `src/features/props/listItemTranslations.ts`; Tests siehe
  `docs/canvas-bound-text.md`. Neue Meldungen sind in allen 18 Katalogen übersetzt (der Paritätstest lässt englische
  Kopien nicht zu).

**Sprachumschalter.** Sprachen, `base` und `trailingSlash` kommen aus der Config; der `base`-Pfad wird vor dem Lesen
des Sprachordners entfernt, `defaultLocale` darf der `path` einer `{ path, codes }`-Sprache sein, Codes wie `pt_BR`
werden als `pt-BR` benannt. Gibt es die Seite in der gewählten Sprache nicht, bleibt die Leinwand stehen und ein
Hinweis sagt es. (Wie das geprüft wird: „Sprachumschalter: Routen mit Sprach-Parameter“.) **Offen:** Seiten, die es in einer Sprache nur über Astros `i18n.fallback` (Rewrite) gibt, haben keine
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

## Entwurf: Panel Sprachen

**Ziel.** Webflows Localize-Panel für jede Astro-Website: Settings → **Sprachen** (⌥⇧L, und „Alle Sprachen verwalten“
im Sprachumschalter). Generisch, nichts Website-spezifisches. Dateien in `src/features/siteLocales/` (dieselbe
Funktion wie der Umschalter, deshalb kein eigener Feature-Ordner und keine neue Feature-Kante).

**Tabelle** (`languagesConfig.ts`, `LanguagesPanel.tsx`): pro Sprache Name in der eigenen Sprache („Deutsch“,
`Intl.DisplayNames`), Code, Unterordner (`/` für die Primärsprache ohne `prefixDefaultLocale`, sonst `/<code>/`) und
das Abzeichen „Primärsprache“. Gelesen aus der Antwort von `config:read` (dieselbe wie Config).

- **Hinzufügen:** durchsuchbare Liste gängiger BCP-47-Codes (Suche nach Code, Eigenname und Name in der
  Oberflächensprache) plus freie Eingabe; geprüft wie in Config (`localeValue`), doppelte Codes (Gross/Klein, `_`/`-`)
  abgelehnt. Vorher eine Bestätigung (2026-12-20): Nur die astro.config ändert sich; ob es unter `/<code>/` Seiten
  gibt, entscheiden die Routen der Website (baut `getStaticPaths` die Sprachen aus einer festen Liste, muss der Code
  dort ergänzt werden; Stacki ändert keine Seitendatei). Schreibt nur `i18n.locales` (neue Sprache ans Ende). Hinweis
  danach: „Bis zur Übersetzung zeigt sie den Text auf <Primärsprache>.“
- **Ein Zuhause** (2026-12-20): Das Panel ist der einzige Ort, an dem `i18n.locales` und `i18n.defaultLocale` geändert
  werden (`SETTING_HOMES` in `shared/properties/settingHomes.ts`, Panel `languages`). Config zeigt beide weiter oben
  in seinem Abschnitt „Sprachen“, aber nur lesend, mit Tooltip „Bearbeitet unter Einstellungen > Sprachen.“ und Knopf
  „In ‚Sprachen‘ bearbeiten“ (`CONFIG_SHOWS`: gezeichnet, nicht „exponiert“; kein Zurücksetzen, „Abschnitt
  zurücksetzen“ lässt sie aus). Muster wie Pakete/Weiterleitungen (`ownerAction` in `ConfigRow.tsx`). Nur solange
  das Panel sie ändern kann (`handedOff` in `configModel.ts`: Wert oder nicht gesetzt): Als Code geschrieben
  (`locales: LOCALES`) ist das Panel gesperrt, und Config zeigt die Zeile wie jede Code-Zeile, die Konstante dort
  bearbeitbar, wo sie steht, sonst kämen die Sprachen nirgends mehr zu ändern. Daten-seitig
  bleiben beide normale Optionen (sonst könnte das Panel sie nicht über `config:change` schreiben). Der Rest von `i18n`
  (Routing, Fallback, Domains) bleibt in Config.
- **Erste Sprache:** Weil Config die Sprachen nicht mehr ändert, richtet das Panel eine Website ohne Sprachen selbst
  ein: „Primärsprache wählen“ (dieselbe Auswahl wie Hinzufügen), Bestätigung, schreibt `locales: [code]` und
  `defaultLocale: code` in einem Schritt (neuer `i18n`-Block; Astro liefert die Sprache an der Wurzel aus).
- **Entfernen** (nicht für die Primärsprache): Bestätigung, die sagt, dass **nur die astro.config** sich ändert und
  nichts gelöscht wird (Übersetzungen in Wörterbüchern und CMS, Seitendateien im Sprachordner bleiben). Schreibt nur
  `i18n.locales`.
- **Primärsprache wechseln:** Bestätigung mit der Wirkung auf die Adressen (ohne Präfix: Astro liefert die neue
  Primärsprache an der Wurzel aus, die alte unter `/<code>/`; **keine Seitendatei wird verschoben**, eine Website mit
  einem Seitenordner pro Sprache verschiebt selbst oder leitet weiter). Schreibt nur `i18n.defaultLocale`.
- **Abgelehnt mit Hinweis**, solange `i18n.fallback` oder `i18n.domains` die Sprache nennen (Astro würde die Config
  sonst ablehnen): Entfernen einer Sprache, die dort als Quelle, Ziel oder Domain steht; Primärsprache für eine Sprache,
  die selbst einen Fallback hat. Per Code geschriebene Optionen werden nicht geprüft (Astro meldet es beim Start).
- **Schreiben** ausschliesslich über `config:change` (Planer der Site-Einstellungen, liest zurück, verweigert Code,
  ein Undo-Schritt). Neu: eine Liste, die am Ende wächst oder ein Element verliert, wird Element für Element geändert
  (`electron/project/astroConfig/configListEdit.ts`), damit `locales` über mehrere Zeilen samt Kommentaren bleibt.
- **Gesperrt** (Tabelle sichtbar, keine Aktionen, Grund genannt, Knopf „Config öffnen“): Sprachen per Code
  (`locales: LOCALES`), Einträge `{ path, codes }`, blockierte Config, Primärsprache nicht in der Liste. Keine Sprachen:
  Hinweis auf Config. Ohne Code-Recht: nur lesen.
- Nach jeder Änderung bekommt der Umschalter die neuen Sprachen sofort (`setCanvasSite`).

**Neue Sprache erbt** (geprüft, Tests in `translationText.test.ts` und `translationStatus.test.ts`): Für eine Sprache
ohne Eintrag, ohne Teil im Wörterbuch oder ohne eigene Datei liefert der Resolver den Text der Primärsprache mit
Zustand `inherited` (Schlüssel zuerst, Sprache zuerst, eine Datei pro Sprache). Nichts bleibt leer, nichts stürzt ab.
Was die **Website** selbst unter `/fr/…` zeigt, entscheidet ihr Code (ihr `t()`-Rückfall und ob ihre Routen die
Sprachen aus der Config lesen); Stacki ändert dafür keine Seitendateien. Übersetzte CMS-Felder kennen nur die
Sprachen aus `sanity.config` (siehe „Übersetzte Sanity-Felder“), eine neue Astro-Sprache erscheint dort erst, wenn
sie auch dort steht.

**Übersetzungsstand** (`src/editor/translationInventory.ts`, `translationStatus.ts`, `TranslationStatusView.tsx`):

- Wörterbücher: Alle `.astro`-Dateien aus dem Scan (Seiten, Layouts, Komponenten) werden nach Aufrufen
  `name("schlüssel")` / `name("schlüssel", sprache)` durchsucht; **jeder Aufruf geht an denselben Resolver wie die
  Leinwand**, einmal pro Sprache. Zählt also genau das, was Stacki auch anzeigen und bearbeiten kann. Gezählt wird beim
  Öffnen des Panels (Ladeanzeige), „Neu zählen“ zählt erneut. Texte ohne Wort in der Primärsprache zählen nicht.
- Zustand je Sprache: **übersetzt** (eigenes, nicht leeres Wort), **erbt** (kein Eintrag oder leerer Eintrag).
  Anzeige: „12 übersetzt · 3 erben · 15 insgesamt“.
- CMS: auf Knopfdruck („CMS-Felder zählen“), weil jedes Dokument einzeln gelesen wird (gespeicherte Verbindungen,
  nacheinander; eine Sammlung, deren erstes Dokument kein übersetztes Feld hat, wird übersprungen). Nur Felder der
  obersten Ebene; CMS-Sprache passt zur Website-Sprache über den Code (Gross/Klein, `_`/`-` egal).
- Aufgeklappt: die erbenden Texte, gruppiert nach Wörterbuch-Datei bzw. CMS-Dokument. Klick: Wörterbuch-Eintrag im
  Code-Fenster an seiner Zeile (der Eintrag der Sprache bzw. die Stelle, an der er eingefügt würde; nur mit Code-Recht),
  CMS-Feld öffnet das Dokument im CMS-Panel mit dieser Sprache gewählt (`src/ui/cmsLanguageRequest.ts`, gilt nur für
  genau dieses Dokument). „Neu zählen“ zählt ein schon gezähltes CMS mit; nach einer Sprachänderung wird es neu
  angeboten statt mit alten Sprachen weitergezählt. Tooltip
  „Verwendet in …“ nennt die Astro-Dateien. **Nicht gebaut:** Sprung auf Seite und Element auf der Leinwand (der
  Resolver kennt die Datei, nicht das Element); ohne bekanntes Ziel wird der Text ohne Link gezeigt.

**hreflang-Prüfung** (`hreflang.ts`, `HreflangCheck.tsx`, nur lesend): „Diese Seite prüfen“ liest die Seite der
Leinwand so, wie der Dev-Server sie rendert (`audit:render` des Hauptprozesses, nur Loopback), und markiert jede Sprache
und `x-default` als vorhanden/fehlend (`<link rel="alternate" hreflang>` im Kopf; `de-CH` zählt für `de`, ausser die
Website hat selbst eine Sprache `de-CH`). Fehlt etwas:
kurzer Hinweis und kopierbare Zeilen für den Kopf eines Layouts mit `getAbsoluteLocaleUrl` aus `astro:i18n` (Sprachordner
und `base` der Website werden aus dem Pfad entfernt). Es wird **keine** Datei der Website geändert.

**Bewusst nicht gebaut** (Entscheid des Eigentümers, 2026-12-20): Weiterleitung nach Browsersprache, Schalter
„Sprache veröffentlichen“. Ausserdem nicht:
Reihenfolge der Sprachen ändern, Domains pro Sprache (`i18n.domains`, steht in Config).

**Tests:** `test/electron/project/astroConfig/configListEdit.test.ts` (ODA-ähnliche Config mit Kommentaren,
hinzufügen/entfernen/Primärsprache, Code abgelehnt, erste Sprache ohne `i18n`-Block), `test/renderer/features/languagesConfig.test.ts`,
`languagesPanel.test.js` (jsdom: Tabelle, Bestätigungen inkl. Hinzufügen mit Routen-Hinweis, Abbrechen sendet nichts,
erste Sprache, gesperrt), `test/renderer/configOptions/configModel.test.js` (Sprachen in Config nur lesend),
`test/shared/properties/settingHomes.test.ts` (ein Zuhause),
`translationStatus.test.ts` (übersetzt/leer/fehlt, neue Sprache erbt alles, CMS-Felder), `hreflang.test.ts`.
