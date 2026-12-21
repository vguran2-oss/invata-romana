# Brădut – Rumänisch lernen 🐻

Spielerische Web-App für Deutschsprachige: Rumänisch von A0 bis B1. Reines HTML/CSS/JavaScript (ES-Module), kein Build-Schritt, läuft direkt auf GitHub Pages und als installierbare PWA.

**Live:** <https://vguran2-oss.github.io/invata-romana/>

> Status: **Phase 1** (Grundgerüst + Speichersystem). Lektionen folgen in Phase 2.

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
js/       app, router, ui, db, storage-backup, migrations, save-manager, export-import
tests/    harness.js, suite.js, run-node.mjs, test-runner.html
data/     units/ (ab Phase 2)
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

Ab Phase 2: JSON-Datei in `data/units/` ablegen (Format wird in Phase 2 dokumentiert) und in `data/units/index.json` eintragen. Rumänische Texte immer mit **ș/ț (Komma)**, nicht ş/ţ (Cedille).

## Commit-Konvention

Conventional Commits mit fortlaufender ID: `feat(P1-003): Kurzbeschreibung` und im Body eine Liste „Neu:“. Siehe `CHANGELOG.md`.
