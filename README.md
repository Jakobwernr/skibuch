# Skibuch

Web-App für Skitage, Skitouren und Skipflege. Alle Daten bleiben im Browser des jeweiligen Geräts, es gibt keinen Server und kein Konto.

**Auf dem iPhone:** Seite in Safari öffnen, „Teilen“ und dann „Zum Home-Bildschirm“ wählen. Danach über das neue Symbol starten, auch ohne Netz.

## Entwicklung

Reines HTML, CSS und JavaScript ohne Abhängigkeiten.

- `model.js`: Zählweise und Backup-Format, `test.mjs`: Tests dazu (`node --test`)
- `app.js`: Oberfläche, `scene.js`: Landschaft und Symbole
- `sw.js`: Offline-Speicher
- `./veroeffentlichen.sh "Was ist neu"`: testen und hochladen
