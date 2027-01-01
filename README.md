# Eat

Kalorien und Nährwerte zählen, kostenlos und ohne Konto. Alle Daten bleiben auf dem Gerät.

- Strichcodes scannen, Grundlebensmittel, Backwaren und 80.000 Markenprodukte schon beim Tippen suchen, auch ohne Internet; Seltenes online nachschlagen
- Eigene Produkte, Schnelleintrag, eigene Vorlagen, zuletzt Gegessenes je Mahlzeit
- Protein, Kohlenhydrate, Fett, dazu Ballaststoffe, Zucker, Salz, Vitamine und Mineralstoffe
- Eigene Ziele für Ruhe- und Trainingstage, Wasser, Gewicht mit Trend, Verlauf, Backup als Datei mit Erinnerung alle 7 Tage
- Wochenbericht, Suche nach guten Nährstoffquellen, Verbrauch, der aus Essen und Gewicht mitlernt
- Rezepte: Bibliothek mit 32 Rezepten, eigene Rezepte, Zutatenlisten einfügen, Wochenplan mit Einkaufsliste
- Training und Aktivitäten: Trainingstage aus der Gym-App einfügen, Joggen, Inliner und mehr mit geschätztem Verbrauch, Schritte; das Tagesziel passt sich an
- Vom linken Rand wischen geht eine Seite zurück
- Eintrag in einer Mahlzeit nach links wischen zum Löschen, mit „Rückgängig“
- Zahnrad oben rechts: Design, Backup und Informationen zur App
- Vier Stile in fünf Farben

## Auf dem iPhone installieren

1. In den Einstellungen des Repos unter **Pages** als Quelle „Deploy from a branch“, Branch `main` und Ordner `/ (root)` wählen.
2. Nach etwa einer Minute https://swayzz90.github.io/Eat/ in Safari öffnen.
3. Teilen, „Zum Home-Bildschirm“. Ab dann immer über das Symbol öffnen, denn Safari und die installierte App haben getrennte Speicher.

## Entwickeln

Kein Build-Schritt, keine Abhängigkeiten.

| Zweck | Befehl |
| --- | --- |
| Starten | `npm start`, dann http://localhost:8080 |
| Rechen- und Datentests | `npm test` |
| Bedienung im Browser testen (braucht Playwright) | `node test/e2e.mjs` |
| Lebensmittelliste neu erzeugen | `python3 tools/bls.py BLS_4_0_Daten_2025_DE.xlsx` |
| Markenprodukte neu erzeugen | siehe `tools/produkte.py` |

`js/nutri.js` rechnet (Summen, Ziele, Trend), `js/store.js` speichert in IndexedDB, `js/foods.js` sucht Lebensmittel, `js/scan.js` liest Strichcodes, `js/recipes.js` kümmert sich um Rezepte, `js/move.js` um Training und Schritte, `js/app.js` zeigt die Ansichten. Alltagsnamen und Portionen stehen in `tools/alltag.txt`, die mitgelieferten Rezepte in `data/rezepte.json`. Sie sind für die App geschrieben. Rezepte aus Büchern gehören nicht ins Repo, die App liest sie als Datei ein und speichert sie nur auf dem Gerät.

Bei jeder Änderung `VERSION` in `sw.js` und `js/app.js` erhöhen, sonst zeigt das Handy den alten Stand.

## Quellen und Lizenzen

- Markenprodukte: [Open Food Facts](https://de.openfoodfacts.org), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). `data/produkte.txt` ist ein Auszug daraus (80.000 Produkte aus Deutschland, gekürzt auf Name, Marke, Nährwerte und Portion) und steht selbst unter der ODbL.
- Energieverbrauch: MET-Werte aus dem [Compendium of Physical Activities](https://pacompendium.com) (2024). Gerechnet wird (MET − 1) × kg × Stunden.
- Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de). Für `data/bls.json` wurden Nährstoffe ausgewählt, Werte gerundet, Spuren als 0 gesetzt, ein offensichtlicher Ausreißer (Vitamin A bei Magermilch) entfernt sowie Alltagsnamen und Portionen ergänzt.
- Markenprodukte: [Open Food Facts](https://world.openfoodfacts.org), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Wird live abgefragt und liegt nicht im Repo.
- Strichcode-Leser: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm), MIT, siehe `vendor/zxing-wasm-LICENSE.txt`.
