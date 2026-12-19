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
- [ ] Sprachumschalter auf der Leinwand (Astro-i18n-Routen)
- [ ] Übersetzungstexte auf der Leinwand bearbeiten
