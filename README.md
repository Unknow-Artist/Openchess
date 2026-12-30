# Openchess

Schach lernen und spielen, komplett offline. Openchess ist eine Windows-App mit Bots in sieben Stärken, einem Coach, Rätseln, einem Lernweg und Partieanalyse. Du brauchst weder ein Konto noch Internet.

![Hauptmenü von Openchess](docs/bilder/menue.png)

## Das kannst du machen

- **Gegen Bots spielen:** sieben Gegner von 400 Elo bis zu Stockfish in voller Stärke, mit oder ohne Uhr
- **Mit dem Coach spielen:** Er gibt dir bei jedem Zug einen Tipp und eine zweite Chance bei großen Fehlern. Züge darfst du immer zurücknehmen.
- **Partien analysieren:** Gewinnchance, Genauigkeit und Erklärungen zu den wichtigen Momenten
- **Rätsel lösen:** ein Weg mit 32 Stufen und jeden Tag drei neue Rätsel in verschiedenen Schwierigkeiten
- **Taktik üben:** Gabel, Fesselung, Spieß, Abzug, Verteidiger beseitigen und Grundreihenmatt, erst erklärt, dann geübt
- **Schritt für Schritt lernen:** 48 Schritte mit Lektionen, Quiz, Rätseln und Partien
- **Fehler wiederholen:** Falsch gelöste Rätsel und große Fehler aus deinen Partien kommen nach ein paar Tagen wieder.
- **Fortschritt sehen:** geschätzte Spielstärke, Genauigkeit und deine häufigsten Fehler

Dazu gibt es Töne, Soundeffekte und ruhige Klaviermusik, die du einzeln ausschalten kannst, sowie ein helles und ein dunkles Design.

## Bilder

| | |
|---|---|
| ![Gegnerauswahl](docs/bilder/gegner.png) Gegner wählen | ![Partie mit dem Coach](docs/bilder/coach.png) Mit dem Coach spielen |
| ![Partieanalyse](docs/bilder/analyse.png) Partie analysieren | ![Rätselweg](docs/bilder/raetsel.png) Rätselweg |
| ![Taktik](docs/bilder/taktik.png) Taktik | ![Lernweg](docs/bilder/lernen.png) Lernweg |
| ![Fortschritt](docs/bilder/fortschritt.png) Fortschritt | ![Helles Design](docs/bilder/menue-hell.png) Helles Design |

## Starten

Du brauchst Windows (64 Bit). Es gibt zwei Varianten:

- `Openchess-Portable-<Version>.exe` startet ohne Installation.
- `Openchess-Setup-<Version>.exe` installiert die App.

Beide Dateien entstehen beim Bauen im Ordner `release`. Die exe-Dateien sind nicht signiert, deshalb kann Windows beim ersten Start warnen.

Deine Partien und Fortschritte bleiben auf deinem Computer, im Ordner `%APPDATA%\Openchess`.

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

Openchess steht unter der **GPL-3.0-or-later**. Den Lizenztext findest du in [resources/engine/Copying.txt](resources/engine/Copying.txt).

- [Stockfish 19](https://github.com/official-stockfish/Stockfish), GPL-3.0
- [chessground](https://github.com/lichess-org/chessground) und [chessops](https://github.com/niklasf/chessops), GPL-3.0-or-later
- Rätsel aus der [Lichess-Datenbank](https://database.lichess.org), CC0
- Musik: gemeinfreie Stücke von Bach, Pachelbel, Petzold und Beethoven sowie ein eigenes Stück. Die App erzeugt den Klang selbst.
