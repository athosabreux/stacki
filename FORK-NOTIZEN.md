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
- [ ] Verweis-Titel aus `preview.title`
- [ ] Zweisprachige Sanity-Felder (beide Formen) als Sprachfelder
- [ ] Listen-Titel aus zweisprachigen Feldern
- [x] Sprachumschalter auf der Leinwand (Astro-i18n-Routen), Menü nach Webflow (Suche, „Primärsprache“, „Alle Sprachen verwalten“)
- [x] Übersetzungstexte auf der Leinwand und im Einstellungs-Panel bearbeiten (Zweig `feat/sprachumschalter`)
- [ ] Später (Webflow kann es, hier noch nicht gebaut): Sichtbarkeit eines Elements pro Sprache und
      Klassen-/Style-Overrides pro Sprache.
- [ ] Später: Übersicht „übersetzt / erbt noch / fehlt“ über alle Schlüssel einer Sprache.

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
