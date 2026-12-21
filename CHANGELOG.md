# Changelog

Jede wichtige Änderung hat eine ID `P<Phase>-<Nr.>` (siehe auch `git log`).

## Phase 3 – Gamification

- **P3-001** – Spiellogik: Level, Herzen (+1 alle 30 Min.), Streak mit Streak-Freeze, 3 Tagesquests, 29 Erfolge, Shop-Logik, Sounds, Konfetti, Schema v3 (Zähler) mit Migration. (Hinweis: Im Commit-Text steht „30 Erfolge“, korrekt sind 29.)
- **P3-002** – Oberfläche: Statusleiste (Level, Herzen mit Timer, Streak, Lei), Streak-Karte mit Flamme, Tagesquests, Erfolge-Seite, Shop (Streak-Freeze, Herzen), Herzen und Combo in der Lektion, Übungsrunde für Herzen, Level-Up-Feier, Maskottchen-Reaktionen.

## Phase 2 – Lernengine, Übungen, Units 1–3

- **P2-001** – Antwortprüfung (Diakritika, Tippfehler, mehrere Lösungen) und Spaced Repetition (SM-2).
- **P2-002** – Units 1–3 als JSON (87 Wörter, 24 Sätze, 18 Lektionen) mit automatischer Inhaltsprüfung.
- **P2-003** – Lernengine: Übungs-Builder, Lektions-Session mit Wiederholung falscher Aufgaben, Lernfortschritt und Statistik.
- **P2-004** – Oberfläche: Lernpfad, Lektionsansicht, 7 Übungstypen, Wiederholen-Tab, Audio-Einstellungen, Schema v2 (Migration), Service Worker v2, Ende-zu-Ende-Bot.

## Phase 1 – Grundgerüst und Speichersystem

- **P1-001** – Speichersystem: IndexedDB + localStorage-Snapshot (neuerer Stand gewinnt), schemaVersion mit Migrationen, Export/Import mit Prüfsumme, Reset nur mit Doppelbestätigung + Export, 24 Tests.
- **P1-002** – App-Oberfläche (Start, Einstellungen), Maskottchen Brădut, Dark Mode, Backup-Erinnerung, PWA-Grundlagen (Manifest, Service Worker), README.
- **P1-003** – Deploy auf GitHub Pages (`main`, `/root`), Live-URL im README; auf der Live-Seite geprüft: Speichern, Neuladen, Service Worker aktiv.
