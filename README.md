<h1 align="center">Openchess</h1>

<p align="center">
  <b>Schach lernen und spielen, komplett offline.</b><br>
  Bots, Coach, Rätsel, Lernweg und Partieanalyse in einer Windows-App, ohne Konto und ohne Internet.
</p>

<p align="center">
  <a href="#funktionen">Funktionen</a> ·
  <a href="#starten">Starten</a> ·
  <a href="#tasten">Tasten</a> ·
  <a href="#selbst-bauen">Selbst bauen</a> ·
  <a href="#quellen-und-lizenz">Lizenz</a>
</p>

<p align="center">
  <img src="docs/bilder/menue.png" alt="Hauptmenü von Openchess mit großem König" width="85%">
</p>

## Funktionen

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/bilder/gegner.png" alt="Gegnerauswahl" width="100%"><br>
      <b>Gegner wählen</b><br>
      Sieben Bots von 400 Elo bis zu Stockfish in voller Stärke, mit oder ohne Uhr
    </td>
    <td width="50%" valign="top">
      <img src="docs/bilder/coach.png" alt="Partie mit dem Coach" width="100%"><br>
      <b>Mit dem Coach spielen</b><br>
      Ein Tipp bei jedem Zug, Zurücknehmen und eine zweite Chance bei großen Fehlern
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/bilder/analyse.png" alt="Partieanalyse" width="100%"><br>
      <b>Partien analysieren</b><br>
      Gewinnchance, Genauigkeit und Erklärungen zu den wichtigen Momenten
    </td>
    <td width="50%" valign="top">
      <img src="docs/bilder/raetsel.png" alt="Rätselweg" width="100%"><br>
      <b>Rätsel lösen</b><br>
      Ein Weg mit 32 Stufen und jeden Tag drei neue Rätsel
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/bilder/taktik.png" alt="Taktik" width="100%"><br>
      <b>Taktik üben</b><br>
      Sechs Motive wie Gabel und Fesselung, erst erklärt, dann geübt
    </td>
    <td width="50%" valign="top">
      <img src="docs/bilder/lernen.png" alt="Lernweg" width="100%"><br>
      <b>Schritt für Schritt lernen</b><br>
      48 Schritte mit Lektionen, Quiz, Rätseln und Partien
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/bilder/fortschritt.png" alt="Fortschritt" width="100%"><br>
      <b>Fortschritt sehen</b><br>
      Geschätzte Spielstärke, Genauigkeit und deine häufigsten Fehler
    </td>
    <td width="50%" valign="top">
      <img src="docs/bilder/menue-hell.png" alt="Hauptmenü im hellen Design" width="100%"><br>
      <b>Hell oder dunkel</b><br>
      Zwei Designs aus Holz und Messing
    </td>
  </tr>
</table>

Außerdem dabei:

- **Fehler wiederholen:** Falsch gelöste Rätsel und große Fehler aus deinen Partien kommen nach ein paar Tagen wieder.
- **Töne und Musik:** Zuggeräusche, Soundeffekte und ruhige Klaviermusik lassen sich einzeln ausschalten.
- **Alles bleibt bei dir:** Partien und Fortschritte liegen nur auf deinem Computer.

## Starten

Du brauchst Windows (64 Bit). Es gibt zwei Varianten:

- `Openchess-Portable-<Version>.exe` startet ohne Installation.
- `Openchess-Setup-<Version>.exe` installiert die App.

Beide Dateien entstehen beim Bauen im Ordner `release`. Die exe-Dateien sind nicht signiert, deshalb kann Windows beim ersten Start warnen.

Gespeichert wird im Ordner `%APPDATA%\Openchess`.

## Tasten

| Taste | Wirkung |
|---|---|
| `Esc` | Einstellungen öffnen und schließen |
| `F` | Brett in der Partie drehen |
| `Strg` + `Z` | Zug zurücknehmen |
| `←` `→` | In der Analyse durch die Züge blättern |

## Selbst bauen

Du brauchst Windows und [Node.js](https://nodejs.org) ab Version 24. Stockfish liegt schon im Projekt.

```powershell
npm install
npm start
```

| Befehl | Zweck |
|---|---|
| `npm start` | App bauen und starten |
| `npm test` | Tests ausführen, einige davon mit echtem Stockfish |
| `npm run typecheck` | Typen prüfen |
| `npm run exe` | Portable Version und Installer in `release` erstellen |

Ganze Abläufe in der App prüfst du nach `npm run build` zum Beispiel so:

```powershell
node tests/e2e/run.mjs coach bilder-test
```

Das zweite Wort ist der Ablauf, das dritte der Ordner für die Bildschirmfotos.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/core` | Schachlogik, Bots, Coach, Auswertung und Lerninhalte |
| `src/main` | Electron, Stockfish und Datenbank |
| `src/renderer` | Oberfläche mit React |
| `src/shared` | gemeinsame Typen und die ausgewählten Rätsel |
| `resources/engine` | Stockfish mit Lizenztext |
| `tests` | Tests und Abläufe in der echten App |

Technik: Electron, React, TypeScript, Vite und SQLite. Der ausführliche Bauplan steht in [PLAN.md](PLAN.md).

## Quellen und Lizenz

Copyright (C) 2026 Unknow-Artist

Openchess ist freie Software: Du darfst es unter den Bedingungen der GNU General Public License, Version 3 oder (nach deiner Wahl) jeder späteren Version, weitergeben und verändern. Openchess wird ohne jede Garantie bereitgestellt. Einzelheiten stehen in der Datei [LICENSE](LICENSE).

Openchess verwendet:

- [Stockfish 19](https://github.com/official-stockfish/Stockfish), GPL-3.0
- [chessground](https://github.com/lichess-org/chessground) und [chessops](https://github.com/niklasf/chessops), GPL-3.0-or-later
- Rätsel aus der [Lichess-Datenbank](https://database.lichess.org), CC0
- Musik: gemeinfreie Stücke von Bach, Pachelbel, Petzold und Beethoven sowie ein eigenes Stück. Die App erzeugt den Klang selbst.
