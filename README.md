# Brădut – Rumänisch lernen 🐻

Spielerische Web-App für Deutschsprachige: Rumänisch von A0 bis B1. Reines HTML/CSS/JavaScript (ES-Module), kein Build-Schritt, läuft direkt auf GitHub Pages und als installierbare PWA.

**Live:** <https://vguran2-oss.github.io/invata-romana/>

> Status: **Phase 2** – Lernengine, 7 Übungstypen, Antwortprüfung, Spaced Repetition und die Units 1–3 sind fertig. Gamification (Herzen, Münzen, Streak, Quests) folgt in Phase 3.

## Installation / lokal starten

Benötigt nur Node.js (für den Mini-Server und die Tests). Module funktionieren nicht über `file://`, daher:

```bash
node tools/serve.mjs 8080
```

Dann <http://localhost:8080/> öffnen. Auf dem Handy: Seite öffnen → „Zum Startbildschirm hinzufügen“.

## Tests

```bash
npm test
```

Im Browser (mit echter IndexedDB): `http://localhost:8080/tests/test-runner.html`.

## Struktur

```
index.html, manifest.json, sw.js
css/      base, components, animations
js/       app, router, ui, db, storage-backup, migrations, save-manager, export-import,
          answer-check, srs, audio, content, exercise-builder, session, learning,
          exercises/ (choice, match, translate, tiles, listen, gap, speak), views/ (path, lesson)
tests/    harness.js, suite.js, answer-srs-suite.js, content-suite.js, engine-suite.js,
          e2e-bot.js, run-node.mjs, test-runner.html
data/     units/ (unit-01 … unit-03, index.json)
assets/   icons/ (später svg/, sounds/)
tools/    serve.mjs
```

## Fortschritt geht nie verloren

- Speichern nach **jeder** Änderung, sofort in IndexedDB **und** als komprimierter Snapshot in localStorage; beim Start gewinnt der neuere Stand und die andere Quelle wird repariert.
- `navigator.storage.persist()` verhindert automatisches Löschen durch den Browser.
- Versioniertes Schema (`schemaVersion`) mit Migrationen in `js/migrations.js`. Ein Spielstand aus einer *neueren* App-Version wird nie überschrieben.
- „Spielstand sichern/laden“ in den Einstellungen (JSON mit Prüfsumme). Wöchentliche Backup-Erinnerung.
- Reset nur mit zweifacher Bestätigung, automatischem Export und interner Sicherheitskopie.

### Schema ändern (Entwickler)

1. `SCHEMA_VERSION` in `js/migrations.js` erhöhen.
2. `MIGRATIONS[neueVersion] = (save) => { … return save; }` ergänzen.
3. `defaultSave()` anpassen und einen Test in `tests/suite.js` hinzufügen.
4. `CACHE` in `sw.js` hochzählen.

## Neue Units hinzufügen

1. `data/units/unit-04.json` anlegen (Vorlage: `unit-02.json`) und in `data/units/index.json` unter `units` eintragen.
2. Dateiname auch in `sw.js` (Liste `SHELL`) ergänzen und `CACHE` hochzählen, damit die Unit offline verfügbar ist.
3. `npm test` ausführen. Die Inhaltstests prüfen IDs, Verweise, Lückentexte, 4–6 Lektionen pro Unit und verbieten Cedillen (ş/ţ). Rumänische Texte immer mit **ș/ț (Komma)**.

Format einer Unit:

```jsonc
{
  "id": "u04", "title": "…", "emoji": "🏷️", "topic": "substantive", "goal": "Lernziel …",
  "tip": { "title": "…", "html": "<p>Tipp-Karte der Unit</p>" },
  "words": [ { "id": "u04-w01", "ro": "băiatul", "de": ["der Junge", "Junge"], "visual": "👦" } ],
  "sentences": [ { "id": "u04-s01", "ro": "Băiatul citește.", "altRo": [], "de": ["Der Junge liest."] } ],
  "lessons": [
    { "id": "u04-l1", "title": "…", "tip": { "title": "…", "html": "…" },
      "words": ["u04-w01"], "sentences": ["u04-s01"],
      "gaps":  [ { "ro": "Băiat___ citește.", "de": "Der Junge liest.", "answer": ["ul"], "options": ["ul", "a", "le", "i"] } ],
      "quiz":  [ { "q": "Frage?", "options": ["A", "B"], "answer": "A", "explain": "Warum." } ] },
    { "id": "u04-test", "title": "Abschlusstest", "test": true }
  ]
}
```

- `de[0]` wird als Hauptübersetzung angezeigt, alle weiteren `de`-Einträge (und `altRo`) gelten als richtige Alternativen.
- Aus `words` und `sentences` erzeugt `js/exercise-builder.js` automatisch Auswahl-, Zuordnungs-, Tipp-, Hör- und Baustein-Aufgaben. `gaps` und `quiz` sind handgeschrieben.
- Wörter dürfen in Lektionen anderer Units wiederverwendet werden (z. B. `u01-w09` in Unit 2).

## Lernsystem

- **Antwortprüfung** (`js/answer-check.js`): Groß-/Kleinschreibung und Satzzeichen egal, mehrere richtige Antworten, fehlende Sonderzeichen („sa“ statt „să“) = „fast richtig“ mit Hinweis, kleine Tippfehler per Levenshtein. Bei Lückentexten sind Sonderzeichen Pflicht (casa ≠ casă).
- **Spaced Repetition** (`js/srs.js`, SM-2): Jedes Wort hat eine Karte. Falsche Wörter sind nach 10 Minuten wieder fällig. Der Tab „Wiederholen“ mischt fällige und schwächste Wörter.
- **Lektion** (`js/session.js`): falsche Aufgaben kommen nach ca. 3 Aufgaben wieder (max. 3 Versuche). Abschlusstests zählen ab 70 %.
- **Audio** (`js/audio.js`): Web Speech API `ro-RO`. Ohne rumänische Stimme erscheint ein Hinweis, Hörübungen werden dann ausgelassen.

## Ende-zu-Ende-Test im Browser

Mit laufendem Server in der Browser-Konsole:

```js
const { playLesson } = await import('/tests/e2e-bot.js');
location.hash = '#/lesson/u01-l1';
await playLesson({ wrongFirst: true, typo: true });
```

## Commit-Konvention

Conventional Commits mit fortlaufender ID: `feat(P1-003): Kurzbeschreibung` und im Body eine Liste „Neu:“. Siehe `CHANGELOG.md`.
