# Openchess: Bauplan

Eine Schach-Lern-App für Windows, die komplett offline läuft. Stockfish rechnet, die App erklärt auf Deutsch, was passiert ist und was du daraus lernst.

Zum Plan gehört ein anklickbarer Entwurf: [design/entwurf.html](design/entwurf.html).

## 1. Worum es geht

**Kernidee:** Stockfish sagt nur „+1,8, bester Zug Sxf7“. Ein Lernender braucht das *Warum*. Openchess übersetzt Engine-Ausgaben in Erklärungen und macht aus deinen eigenen Fehlern Übungen.

Der Lernkreislauf:

1. **Spielen** gegen einen Gegner auf deinem Niveau.
2. **Verstehen:** Die Analyse zeigt die wenigen entscheidenden Momente.
3. **Üben:** Jeder Fehler wird zur Aufgabe, dazu kommen passende Taktikaufgaben.
4. **Wiederholen:** Aufgaben kommen zurück, kurz bevor du sie vergisst.

**Zielgruppe:** Anfänger bis etwa 1600 Elo.

**Nicht in Version 1:** Online-Spiel, Benutzerkonten, Handy-Version, Schachvarianten, KI-Chat.

## 2. Festgelegte Entscheidungen

| Thema | Wahl | Grund |
|---|---|---|
| App-Hülle | Electron | Braucht nur Node.js. Tauri wäre kleiner, verlangt aber zusätzlich Rust und die C++-Build-Tools. |
| Sprache | TypeScript (strict) | Ein Typsystem für Oberfläche, Logik und Engine-Anbindung |
| Oberfläche | React + Vite | Verbreitet, schneller Entwicklungsablauf |
| Zustand | Zustand | Klein, reicht für diese App |
| Brett | @lichess-org/chessground | Das Brett von Lichess: Ziehen, Pfeile, Animationen fertig |
| Schachregeln | chessops | Legale Züge, FEN, PGN, passt zu chessground |
| Engine | Stockfish 19 als eigener Prozess | Schneller als die WebAssembly-Variante im Browser |
| Datenbank | SQLite (node:sqlite, in Electron eingebaut) | Eine Datei, schnell, leicht zu sichern |
| Wiederholung | Eigene feste Abstände | 2, 5, 12 und 30 Tage, ohne zusätzliches Paket |
| Tests | Vitest + Playwright | Logik und echte Bedienung |
| Installer | electron-builder | Erzeugt eine `.exe` für Windows |

**Lizenz:** Stockfish, chessground und chessops stehen unter der GPL. Privat ist das ohne Folgen. Gibst du die App weiter, muss sie unter GPL-3.0 stehen und der Quellcode verfügbar sein. Der Plan geht davon aus, dass Openchess GPL-3.0 wird.

**Ausgangslage auf diesem Rechner:** Git ist da. Node.js liegt in `.tools/node`, Stockfish 19 in `resources/engine`.

## 3. Architektur

```
┌──────────────── Renderer (React) ────────────────┐
│ Menü · Rätsel · Spielen · Zuletzt · Taktik · …   │
└───────────────────────┬──────────────────────────┘
                        │ window.api (typisiert, Preload)
┌───────────────────────┴──────── Hauptprozess ────┐
│ GameService   AnalysisService   TrainingService  │
│       │              │                 │         │
│  EngineManager ── Coach-Modul     Datenbank      │
└───────┬───────────────────────────────┬──────────┘
        │ UCI über stdin/stdout         │
  Stockfish (Gegner)              openchess.db
  Stockfish (Analyse)
```

Regeln:

- Die Oberfläche spricht nie direkt mit Stockfish oder der Datenbank.
- `contextIsolation` an, `nodeIntegration` aus, keine Netzwerkzugriffe zur Laufzeit.
- Schachlogik und Coach sind reine Funktionen ohne Electron und dadurch einzeln testbar.

### Ordnerstruktur

```
Openchess/
├─ PLAN.md
├─ design/entwurf.html
├─ resources/
│  ├─ engine/              Stockfish + Lizenztext
│  ├─ puzzles/             aufbereitete Aufgaben
│  └─ learn/               Lernweg und Lektionen (gebaut als src/core/learn.ts)
├─ scripts/import-puzzles.ts
├─ src/
│  ├─ main/
│  │  ├─ engine/           uci-parser.ts, engine-process.ts, engine-manager.ts
│  │  ├─ services/         game.ts, analysis.ts, training.ts
│  │  ├─ db/               schema.sql, migrations/, repositories/
│  │  └─ ipc.ts
│  ├─ preload/index.ts
│  ├─ core/                reine Logik, ohne Electron
│  │  ├─ chess/            notation-de.ts, position.ts
│  │  ├─ coach/            motifs/, explain.ts, hints.ts, texts-de.ts
│  │  ├─ opponent/         opponents.ts, choose-move.ts
│  │  └─ rating/           rating.ts, classify.ts
│  ├─ renderer/
│  │  ├─ screens/          Menu, PuzzleTrail, Puzzle, Opponents, Game, CoachGame, History, Review, Tactics, Learn
│  │  ├─ components/       Board, EvalBar, MoveList, CoachPanel, HintLadder, PawnTrail
│  │  └─ styles/tokens.css
│  └─ shared/types.ts
└─ tests/                  unit/, e2e/, positions/
```

## 4. Stockfish-Anbindung

Zwei getrennte Prozesse, damit Einstellungen des Gegners nie die Analyse verfälschen.

| | Gegner | Analyse |
|---|---|---|
| Threads | 1 | 2 (Rechner hat 4) |
| Hash | 64 MB | 256 MB |
| MultiPV | 1, unter 1320 Elo 8 | 3 |
| Stärke | begrenzt | voll |
| Suche | `movetime` je nach Gegner | live 500 ms, nach der Partie 300 ms je Stellung |

Ablauf:

1. Start: `uci` → auf `uciok` warten → Optionen → `isready` → `readyok`.
2. Neue Partie: `ucinewgame`, danach `isready`.
3. Suche: `position startpos moves …`, dann `go movetime …`.
4. Abbruch: `stop`, und das `bestmove` der alten Suche verwerfen. Jede Suche trägt eine laufende Nummer, sonst landen alte Ergebnisse in neuen Stellungen.
5. Absturz: Prozess einmal neu starten und die Stellung wiederholen. Scheitert das, erscheint eine Meldung mit „Engine neu starten“.

**Vorzeichen:** UCI-Bewertungen gelten aus Sicht der Seite am Zug. Der Parser rechnet sie sofort in Weiß-Sicht um.

### Gegnerstärke

Stockfish lässt sich über `UCI_Elo` nur von 1320 bis 3190 drosseln. Für Anfänger ist 1320 zu stark, daher zwei Verfahren:

- **Ab 1320:** `UCI_LimitStrength` und `UCI_Elo`.
- **Darunter:** Stockfish liefert 8 Kandidaten. Die App wählt per Zufall, gewichtet nach Verlust: Je schwächer der Gegner, desto eher ein schwächerer Zug. Die schwächsten „übersehen“ außerdem gelegentlich Taktiken ab zwei Zügen Tiefe. Einzügige Matts lassen sie nicht absichtlich zu.

Der Spieler wählt keine Stufe, sondern einen Gegner mit Namen und Charakter:

| Gegner | Ziel-Elo | Spielweise | Umsetzung |
|---|---|---|---|
| Emil | ca. 400 | lässt oft Figuren stehen | Kandidatenauswahl, hohe Fehlerquote |
| Nora | ca. 700 | greift früh an | Kandidatenauswahl, Bonus für Schach und Damenzüge |
| Jonas | ca. 1000 | liebt Springergabeln | Kandidatenauswahl, Bonus für Springerzüge |
| Mila | ca. 1300 | ruhig, tauscht gern | Kandidatenauswahl, Bonus für Abtausch |
| Viktor | 1600 | solider Vereinsspieler | `UCI_Elo`, eigene Eröffnungen |
| Selma | 2000 | sehr stark | `UCI_Elo`, eigene Eröffnungen |
| Stockfish | Maximum | ungebremst | keine Begrenzung |

Der Charakter-Bonus entscheidet nur zwischen ähnlich guten Kandidaten, damit die Spielstärke stimmt. Ab 1600 zeigt sich der Charakter allein in der Eröffnungswahl.

Die Werte bis 1300 sind Schätzungen und werden in Meilenstein 2 durch Partien der Gegner gegeneinander abgeglichen. Nach zwei Siegen in Folge schlägt die App den nächsten Gegner vor, nach drei Niederlagen den vorigen. Alle Gegner sind von Anfang an wählbar.

Vor der Partie gegen einen Bot wählbar:

- **Farbe:** Weiß, Zufall oder Schwarz.
- **Bedenkzeit** (Minuten + Sekunden je Zug):

| Art | Auswahl |
|---|---|
| Ohne Uhr | Voreinstellung |
| Bullet | 1 Min, 1 + 1, 2 + 1 |
| Blitz | 3 + 2, 5 Min, 5 + 5 |
| Schnell | 10 Min, 10 + 5, 15 + 10, 20 Min, 30 Min, 60 Min |

- **Hilfen**, einzeln schaltbar oder über eine Vorlage:

| Hilfe | Standard | Alles an | Ernst |
|---|---|---|---|
| Bot redet mit | an | an | aus |
| Bewertungsbalken | aus | an | aus |
| Pfeile für Drohungen | aus | an | aus |
| Pfeile für gute Züge | aus | an | aus |
| Urteil nach jedem Zug | aus | an | aus |
| Hinweise auf Knopfdruck | an | an | aus |
| Züge zurücknehmen | an | an | aus |

Die letzte Auswahl wird gemerkt. Der Bot passt seine Rechenzeit an seine Uhr an. Bewertungsbalken, Pfeile und Urteile kommen von der Analyse-Engine, nie vom gedrosselten Gegner. Die Sprüche der Bots sind feste Texte, passend zu Ereignissen wie Schach, Schlagen oder Patzer.

Zusätzlich gibt es den **Coach** als eigenen Partner, siehe „Coach-Partie“ in Abschnitt 5.

## 5. Der Coach

Das Herzstück. Er arbeitet mit Regeln statt mit einem Sprachmodell: offline, sofort und ohne erfundene Aussagen.

### Zugbewertung

Bewertet wird der Verlust an Gewinnchance, nicht an Bauerneinheiten. Von +9 auf +7 ist egal, von +1 auf −1 nicht.

```
Gewinnchance(cp) = 50 + 50 · (2 / (1 + e^(−0,00368208 · cp)) − 1)
Verlust = Chance vor dem Zug − Chance nach dem Zug   (Sicht des Ziehenden)
```

| Urteil | Verlust in Prozentpunkten |
|---|---|
| Bester Zug | Zug entspricht der ersten Wahl |
| Gut | unter 5 |
| Ungenau | 5 bis unter 10 |
| Fehler | 10 bis unter 15 |
| Patzer | ab 15 |

Matt wird als 100 % oder 0 % behandelt. Die Schwellen sind Startwerte und stehen an einer einzigen Stelle im Code.

### Vom Zug zur Erklärung

1. **Vergleichen:** gespielter Zug, bester Zug und die Widerlegung.
2. **Motive erkennen**, in dieser Reihenfolge:
   1. Matt zugelassen oder verpasst
   2. Figur ungedeckt oder zu wenig gedeckt
   3. Gabel, Fesselung, Spieß, Abzug
   4. Überlastete oder abgelenkte Verteidiger
   5. Grundreihe, unsicherer König
   6. Eröffnungsprinzipien: Entwicklung, Zentrum, Rochade
   7. Bauernstruktur, Freibauer, Figurenaktivität
3. **Prüfen:** Ein Motiv wird nur genannt, wenn die Variante es bestätigt, also zum Beispiel wirklich Material verloren geht.
4. **Formulieren** in drei Teilen: was passiert, warum, worauf künftig achten.
5. **Kein Motiv gefunden?** Dann zeigt die App ehrlich nur die bessere Variante, ohne Begründung zu erfinden.

Beispiel (1.e4 e5 2.Sf3 Sc6 3.Lc4 Sd4 4.Sxe5):

> **4.Sxe5 ist ein Fehler.** Nach 4…Dg5 greift die Dame deinen Springer auf e5 und den Bauern auf g2 zugleich an. Beides kannst du nicht bequem decken.
> **Merke:** Frag dich vor dem Schlagen: Welchen Doppelangriff bekommt mein Gegner?

### Coach-Partie

Der Coach steht unter „Spielen“ ganz oben, getrennt von den sieben KIs. Er spielt gegen dich und hilft dir dabei:

- **Tipp bei jedem Zug:** Vor jedem deiner Züge nennt er die wichtigste Idee der Stellung, ohne den Zug zu verraten. „Zug zeigen“ blendet einen Pfeil ein.
- **Immer zurück:** Züge lassen sich unbegrenzt zurücknehmen, bis zur Grundstellung.
- **Zweite Chance:** Bei einem Patzer (Verlust ab 15 Prozentpunkten) hält das Spiel an, bevor der Coach antwortet. Vorher rechnet er genauer nach. Er zeigt die Widerlegung als Pfeil. Du wählst „Zweite Chance nutzen“ oder „Trotzdem spielen“.
- **Stärke:** Leicht, passend zu mir oder fordernd. „Passend“ richtet sich nach deiner Wertung.
- **Keine Uhr, keine Wertung.** Die Partie wird gespeichert und lässt sich analysieren. Zurückgenommene Patzer werden trotzdem zu Übungsaufgaben.

Ablauf je Zug:

1. Die Analyse-Engine bewertet die Stellung, während du überlegst. Daraus entsteht der Tipp.
2. Nach deinem Zug wird der Verlust berechnet, Ziel unter 0,5 Sekunden.
3. Bei einem Patzer erscheint die zweite Chance, sonst eine kurze Rückmeldung und der Antwortzug.

Findet der Coach keine belegbare Idee, gibt er einen allgemeinen Rat, der zur Stellung passt, etwa zur Entwicklung.

### Hinweise gegen die KIs

Sind Hinweise erlaubt, kommen sie nur auf Knopfdruck und als Treppe:

1. **Frage:** „Welches Feld neben dem König ist schwach?“
2. **Idee:** „Zähle Angreifer und Verteidiger von f7.“
3. **Zug:** Pfeil auf dem Brett mit Begründung.

Patzerwarnung und zweite Chance gibt es nur beim Coach. Für deine Wertung zählen nur Partien, in denen außer „Bot redet mit“ alle Hilfen aus sind.

## 6. Inhalte

### Der Bauernweg

Rätsel und Lernen haben je einen Weg, den du von unten nach oben gehst. Deine Spielfigur ist ein Bauer. Nach acht Schritten, so viele wie Reihen auf dem Brett, wird er umgewandelt: erst Springer, dann Läufer, Turm und Dame. Danach beginnt das nächste Kapitel wieder als Bauer.

- **Zustände:** geschafft (Bereichsfarbe), aktuell (gelb, mit Bauer), offen (blass). Jedes Feld ist anklickbar, gesperrt ist nichts.
- **Springen:** Wer vorspringt, sammelt dort Fortschritt. Der Bauer bleibt auf dem ersten offenen Feld stehen.
- **Anzeige daneben:** gewähltes Feld mit Startknopf, Gesamtfortschritt und die vier Umwandlungen.
- **Liste:** Derselbe Inhalt als Liste, umschaltbar oben rechts.
- **Ein Bauteil:** Beide Wege nutzen dieselbe Komponente `PawnTrail` mit unterschiedlichen Daten.

### Rätselweg

| Kapitel | Stufen | Umwandlung |
|---|---|---|
| Matt in einem Zug | 1 bis 8 | Springer |
| Gabel und Fesselung | 9 bis 16 | Läufer |
| Spieß und Abzug | 17 bis 24 | Turm |
| Matt in zwei Zügen | 25 bis 32 | Dame |

Jede Stufe hat fünf Rätsel und wird schwerer. Stufe 8 jedes Kapitels ist eine gemischte Prüfung. Eine Stufe ist geschafft, wenn alle fünf gelöst sind, Fehlversuche sind erlaubt. Weitere Kapitel lassen sich als Daten ergänzen.

Der Bereich „Taktik“ bleibt zum Nachschlagen und gezielten Üben eines Motivs. Der Rätselweg führt der Reihe nach.

### Tägliche Rätsel

- Zu finden neben dem Rätselweg. Jeden Tag drei Rätsel zur Auswahl: leicht, mittel und schwer. Du löst eins oder alle.
- Die Auswahl zeigt Schwierigkeit und Ziel, aber nicht das Motiv, denn das würde zu viel verraten.
- Ohne Internet: Die App wählt anhand des Datums aus einem eigenen Vorrat von 3.000 besonders schönen Aufgaben.
- Beliebig viele Versuche. Gespeichert wird, ob es beim ersten Versuch und ohne Hinweis gelang.
- Verpasste Tage lassen sich nachholen. Es gibt keine Strafe für Pausen.

### Taktik

Sechs Motive zum Start: Gabel, Fesselung, Spieß, Abzug, Verteidiger beseitigen, Grundreihenmatt. Später: Ablenkung, Hinlenkung, Zwischenzug, Opfer.

Jedes Motiv hat denselben Aufbau: Idee am Brett mit Pfeilen, dann je 10 Aufgaben in Leicht, Mittel und Schwer. Danach kommen gemischte Aufgaben, bei denen das Motiv nicht verraten wird.

Quelle ist die Lichess-Datenbank mit rund 6 Millionen Aufgaben, frei nutzbar. Das Auswahlskript nimmt nur, was die App braucht:

- Beliebtheit mindestens 92, mindestens 1.500-mal gespielt
- Wertung 700 bis 1850, je Reihe ansteigend
- genau eines der sechs Motive je Rätsel, damit Übung und Erklärung zusammenpassen

Zu beachten: Der erste Zug im Datensatz ist der des Gegners. Erst danach beginnt die Aufgabe. Bei Mattaufgaben zählt jedes Matt als richtig, auch wenn nur eine Lösung hinterlegt ist.

### Lernen: der gemischte Lernweg

Der zweite Bauernweg. Jede Einheit hat ein Ziel, genau acht Schritte und endet mit einer Partie. Sie mischt mehrere Arten von Schritten:

| Art | Was passiert |
|---|---|
| Lektion | Kurze Erklärung mit geführten Zügen am Brett |
| Rätsel | 5 Aufgaben zum Thema |
| Quiz | Zwei Züge zur Wahl: Welcher ist besser und warum? |
| Partie | Gegen einen Gegner mit Zusatzziel, etwa „Verliere keine Figur“ |
| Ausspielen | Gewonnene Stellung gegen Stockfish zu Ende bringen |
| Meisterpartie | Züge einer berühmten Partie erraten |
| Rückblick | Eigene Fehler aus alten Partien verbessern |
| Spiel | Kleine Übung, etwa Felder schnell finden |

| Einheit | Inhalt |
|---|---|
| 1. Die ersten Schritte | Figuren, Sonderzüge, Schach, Matt, Patt |
| 2. Nichts mehr verschenken | Ungedeckte Figuren, Angreifer zählen, Drohungen |
| 3. Gut aus der Eröffnung | Zentrum, Entwicklung, Rochade |
| 4. Das Endspiel gewinnen | Matt mit Dame und Turm, Bauernendspiele |
| 5. Taktik im Spiel | Motive in eigenen Partien erkennen |
| 6. Einen Plan finden | Schwache Felder, offene Linien, gute Läufer |

Die ersten vier Einheiten führen bis zur Dame. Die Einheiten 5 und 6 bilden eine zweite Runde: Ein zweiter Bauer wird erst zum Springer, dann zur Dame.

### Wiederholung

Gebaut in 0.9.0 (`src/core/reviews.ts`): Jedes Rätsel, das nicht auf Anhieb klappt, also mit Fehlversuch oder Hilfe, kommt nach 2 Tagen wieder. Klappt es dann auf Anhieb, folgen Abstände von 5, 12 und 30 Tagen, danach fällt es heraus. Ein neuer Fehler beginnt wieder bei 2 Tagen. Eine Runde hat höchstens zehn Rätsel. Feste Abstände statt ts-fsrs, weil sie leicht zu verstehen sind und kein weiteres Paket brauchen. Seit 0.10.0 kommen auch große Fehler (Patzer) aus eigenen Partien dazu, höchstens drei je Partie (`src/core/mistakes.ts`, `src/renderer/mine.ts`). Die App wertet beendete Partien dafür im Hintergrund aus und pausiert, solange gespielt oder geübt wird. Jeder Fehler wird mit längerer Rechnung bestätigt. Beim Üben zählt jeder Zug, den Stockfish für gut hält.

## 7. Design

> **Seit 0.15.0 gilt „Holz und Messing“:** Nussbaum (dunkel) oder Ahorn (hell), Messing als einzige Aktionsfarbe, Überschriften in Sitka, Text in Segoe UI. Das Hauptmenü ist eine Liste links mit einem großen König rechts. Die Farben und Kacheln unten beschreiben den Stand bis 0.14.0.

### Charakter

Modern, klar und verspielt. Große farbige Flächen statt Rahmen, große Schrift, eigene geometrische Figuren. Jeder Bereich hat seine Farbe. Wo gespielt oder gelöst wird, ist das Brett das Größte auf dem Bildschirm. Das Hauptmenü kommt ohne Brett aus.

### Farben

Die App startet dunkel, hell ist umschaltbar.

| Rolle | Dunkel | Hell |
|---|---|---|
| Hintergrund | `#10131E` | `#F1F3F8` |
| Fläche | `#1B2031` | `#FFFFFF` |
| Bedienfläche | `#2A3148` | `#E4E8F2` |
| Text | `#F2F4FB` | `#171B2B` |
| Text, leise | `#A3ABC4` | `#5A6178` |
| Aktion | `#93A9FF` | `#3558F5` |
| Gut | `#62DDB1` | `#117A55` |
| Fehler | `#FF9079` | `#C2361B` |
| Brett hell / dunkel | `#DCE3F5` / `#6A82C4` | `#EAEEF8` / `#7D94D1` |

| Farbe | Wert | Bedeutung |
|---|---|---|
| Blau | `#3558F5` | Spielen und Gegner |
| Flieder | `#BBAAFF` | Rätselweg und tägliche Rätsel |
| Koralle | `#FF7F61` | Taktik, Warnung vor Patzern |
| Mint | `#55D8A9` | Lernen, gelöst, nächster Schritt |
| Gelb | `#FFC940` | Coach, Markierungen und Pfeile für gute Züge |
| Rot | `#FF5A3C` | Pfeile für Drohungen |

Diese Farben sind in beiden Ansichten gleich. Text darauf ist dunkel (`#171B2B`), nur auf Blau weiß. Farbe steht nie allein: Urteile tragen immer auch Text oder Zeichen (`?!`, `?`, `??`).

### Figuren

Eigener Satz aus sechs einfachen Vektorformen, als SVG im Projekt. Dieselben Formen dienen groß angeschnitten als Bild auf den Kacheln. Weiße Figuren haben eine dunkle Kontur, schwarze sind flächig dunkel.

### Schrift und Maße

- **Schrift:** Segoe UI Variable, in Windows 11 enthalten. Überschriften im Schnitt „Display“. Ersatz: Segoe UI.
- **Größen:** 14 / 16 / 20 / 26 / 40 px, Titel im Hauptmenü bis 104 px. Fließtext 16 px, Zeilenhöhe 1,5.
- **Abstände:** 4 / 8 / 14 / 24 / 40 px.
- **Ecken:** Kacheln 24 px, Flächen 20 px, Brett 14 px, Knöpfe 12 px.
- **Notation:** deutsch (K, D, T, L, S), umschaltbar auf Figurensymbole.

### Bewegung

Seitenwechsel 250 ms, Züge 180 ms, Bewertungsbalken 300 ms. Kacheln heben sich beim Überfahren leicht, ihre Figur kippt mit. Bei „Bewegung reduzieren“ in Windows entfällt das alles.

### Bildschirme

Die App startet wie ein Spiel im Hauptmenü. Eine feste Navigationsleiste gibt es nicht. Jede Seite hat oben links einen Weg zurück und oben rechts das Zahnrad für die Einstellungen, die auch `Esc` öffnet.

| Bildschirm | Zweck | Aufbau |
|---|---|---|
| **Hauptmenü** | Bereich wählen | Titel „Openchess“, wechselnder lustiger Schachsatz, sechs farbige Kacheln. Die größte ist „Gegen Bots“ mit Schnellwahl der Bedenkzeit, daneben „Mit dem Coach“. Beide öffnen „Spielen“ mit passender Vorauswahl |
| **Rätsel** | Stufe wählen, Fortschritt sehen | Bauernweg mit 32 Stufen, daneben gewählte Stufe, Fortschritt und die drei täglichen Rätsel |
| → Rätsel | Gewähltes Rätsel lösen | Brett, Ziel, Rückmeldung, Hinweis |
| **Spielen** | Partner wählen | Coach hervorgehoben oben, darunter die sieben Bots, daneben Farbe, Bedenkzeit und Hilfen zum Aufklappen |
| → Coach-Partie | Mit Anleitung spielen | Brett, Tipp zum aktuellen Zug, „Zug zurück“, zweite Chance |
| → Partie | Spielen | Brett, Coach mit Hinweistreppe, Zugliste. Am Ende: „Partie analysieren“ |
| **Zuletzt gespielt** | Alte Partien wiederfinden | Liste mit Schlussstellung, Gegner, Ergebnis, Datum. Filter und häufigste Fehlerart |
| → Analyse | Partie nachspielen und verstehen | Brett mit Bewertungsbalken, anklickbare Züge, Sprung zu Schlüsselmomenten, Erklärung |
| **Taktik** | Motive lernen | Motivauswahl, Beispiel mit Pfeilen, Aufgaben in drei Schwierigkeiten |
| **Lernen** | Von allem etwas | Bauernweg mit 32 Schritten, daneben gewählter Schritt und Fortschritt |

Jede Partie wird automatisch gespeichert, auch abgebrochene. Die Analyse läuft beim ersten Öffnen und wird dann gespeichert, sodass alte Partien sofort erscheinen.

Einstellungen liegen in einem Dialog: Helligkeit, Töne, Notation, Engine-Threads, Sicherung und PGN-Export.

**Fenster:** Mindestgröße 1024 × 700. Unter 1200 px schrumpft die Seitenspalte, das Brett bleibt vollständig sichtbar.

**Tastatur:** `↑` `↓` und `Enter` im Hauptmenü, `Esc` Einstellungen auf und zu, `←` `→` Züge blättern, `F` Brett drehen, `H` nächster Hinweis, `Strg+Z` Zug zurück, Züge auch als Text eingebbar.

**Leere und schwierige Zustände:** Beim ersten Start fragt die App nach Erfahrung (neu, Regeln bekannt, spiele regelmäßig) und schlägt danach Gegner und Einheit vor. Ohne Partien führt „Zuletzt gespielt“ direkt zur Gegnerwahl. Unterbrochene Partien lassen sich fortsetzen, denn jeder Zug wird sofort gespeichert.

## 8. Datenbank

```sql
CREATE TABLE games (
  id INTEGER PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('coach','bot')),
  player_color TEXT NOT NULL CHECK (player_color IN ('white','black')),
  opponent_id TEXT NOT NULL,
  clock_seconds INTEGER,       -- NULL = ohne Uhr
  increment_seconds INTEGER NOT NULL DEFAULT 0,
  helps TEXT NOT NULL DEFAULT '[]', -- JSON-Liste der aktiven Hilfen
  rated INTEGER NOT NULL DEFAULT 0,
  goal TEXT,                   -- Zusatzziel aus dem Lernweg
  start_fen TEXT,
  result TEXT,                 -- '1-0', '0-1', '1/2-1/2', NULL = läuft
  end_reason TEXT
);

CREATE TABLE moves (
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  ply INTEGER NOT NULL,
  uci TEXT NOT NULL,
  fen_after TEXT NOT NULL,
  eval_cp INTEGER,             -- immer aus Sicht von Weiß
  eval_mate INTEGER,
  best_uci TEXT,
  best_line TEXT,
  verdict TEXT,
  motif TEXT,
  hints_used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (game_id, ply)
);

CREATE TABLE puzzles (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('lichess','own')),
  fen TEXT NOT NULL,
  solution TEXT NOT NULL,      -- UCI-Züge, durch Leerzeichen getrennt
  rating INTEGER,
  game_id INTEGER REFERENCES games(id) ON DELETE SET NULL
);

CREATE TABLE puzzle_themes (
  puzzle_id TEXT NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
  theme TEXT NOT NULL,
  PRIMARY KEY (theme, puzzle_id)
);

CREATE TABLE attempts (
  id INTEGER PRIMARY KEY,
  puzzle_id TEXT NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  correct INTEGER NOT NULL,
  hints_used INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL
);

CREATE TABLE reviews (
  puzzle_id TEXT PRIMARY KEY,
  stage INTEGER NOT NULL,      -- 0 bis 3: 2, 5, 12, 30 Tage
  due_on TEXT NOT NULL         -- Kalendertag JJJJ-MM-TT
);

CREATE TABLE daily_puzzles (
  day TEXT NOT NULL,           -- JJJJ-MM-TT
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy','medium','hard')),
  puzzle_id TEXT NOT NULL REFERENCES puzzles(id),
  solved_at TEXT,
  first_try INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, difficulty)
);

CREATE TABLE second_chances (
  id INTEGER PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  fen TEXT NOT NULL,           -- Stellung vor dem Patzer
  played_uci TEXT NOT NULL,
  best_uci TEXT NOT NULL,
  used INTEGER NOT NULL        -- 1 = zurückgenommen, 0 = trotzdem gespielt
);

CREATE TABLE trail_progress (
  trail TEXT NOT NULL CHECK (trail IN ('puzzle','learn')),
  step_id TEXT NOT NULL,       -- feste Kennung, damit neue Schritte nichts verschieben
  done INTEGER NOT NULL DEFAULT 0,  -- bei Rätseln: gelöst von 5
  completed_at TEXT,
  PRIMARY KEY (trail, step_id)
);

CREATE TABLE ratings (
  at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('game','puzzle')),
  value INTEGER NOT NULL
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE INDEX idx_puzzles_rating ON puzzles(rating);
```

Die Datei liegt im Benutzerordner der App. Vor jeder Schemaänderung wird eine Kopie angelegt.

## 9. Meilensteine

**Stand Version 0.17.1:** Eigene Züge klingen sofort beim Loslassen (`soundOf`), nicht erst nach dem Neuzeichnen. In einer virtuellen Maschine mit „Remoteaudio“ kommt die Übertragung zum echten Computer dazu, darauf hat die App keinen Einfluss. Einstellungsfenster (`src/renderer/Settings.tsx`), über das Zahnrad oben rechts auf jeder Seite, auch über einer laufenden Partie: Töne (`sound`), Soundeffekte (`effects`: gelöst, falsch, gewonnen, verloren, remis), Musik (`music`) mit eigenem Regler (`musicVolume`), allgemeine Lautstärke (`volume`, 0 bis 100) und dunkles Design (`theme`). Esc öffnet und schließt das Fenster, zurück geht es über den Knopf oben links. Musik: `src/core/music.ts` enthält die Noten, `src/renderer/music.ts` spielt sie als Klavier. Gemeinfrei: Bach, Präludium C-Dur BWV 846; Petzold, Menuett G-Dur; Pachelbel, Kanon in D; Beethoven, Für Elise. Dazu ein eigenes Stück, keine fremde Aufnahme. Neues Design „Holz und Messing“, vom Nutzer aus vier Entwürfen gewählt (`design/varianten.html`, Variante B). Farben stehen oben in `src/renderer/design.css`, die gedrechselten Figuren in `src/renderer/pieces.tsx`. Es ersetzt die Farben und Kacheln aus `design/entwurf.html`. Züge, Schlagen und Schach haben kurze Töne. Sie werden berechnet (`src/core/sound.ts`), es gibt keine Klangdateien. Schalter im Hauptmenü und oben rechts (Einstellung `sound`). In der Wiederholung lassen sich Aufgaben mit „Nicht mehr üben“ aussortieren und zurückholen (Einstellung `dropped`, der Termin bleibt erhalten). Der Coach und die Analyse erkennen auch Abzug und Grundreihenmatt. Die Seite „Fortschritt“ zeigt geschätzte Elo, Genauigkeit und häufigste Fehler aus den letzten 20 Partien (`src/core/progress.ts`). Falsch gelöste Rätsel und große Fehler aus eigenen Partien kommen nach einem festen Zeitplan wieder. Der Lernweg hat sechs Kapitel mit 48 Schritten. Neu sind „Taktik im Spiel“ und „Einen Plan finden“ als zweite Runde mit einem zweiten Bauern (erst Springer, dann Dame). Der Coach rechnet vor einer Warnung beide Stellungen je 1,2 Sekunden nach (`DEEP_MS`). Das passiert schon beim Urteil „Fehler“, damit er auch knapp übersehene Patzer findet. Coach und Analyse benennen Spieß, Fesselung und gefesselte Verteidiger, aber nur, wenn Stockfishs Variante sie belegt. Lernweg mit Kapiteln zu je acht Schritten: Lektionen, Quiz, Rätsel, kleine Spiele, Meisterpartie, Rückblick auf eigene Fehler, Partien mit Zusatzziel und Ausspielen gegen Stockfish. Die Inhalte stehen in `src/core/learn.ts`, geschaffte Schritte in der Tabelle `learned_steps`. `tests/learn.test.ts` lässt Stockfish jede Lektion und jedes Quiz prüfen. Taktik mit sechs Motiven: Erklärung in Schritten am Brett, dann je 10 Rätsel in Leicht, Mittel und Schwer, dazu eine gemischte Reihe ohne Verrat des Motivs (zusammen 210). Die Erklärungen stehen in `src/core/tactics.ts`. Rätselweg mit 32 Stufen zu je fünf Rätseln und drei tägliche Rätsel (Vorrat für 1.000 Tage, 30 Tage nachholbar). Die Rätsel stammen aus der Lichess-Datenbank (CC0) und liegen in `src/shared/puzzles.json`. `scripts/pick-puzzles.mjs` wählt sie aus. Gelöste Rätsel stehen in der Tabelle `solved_puzzles`, daraus wird der Fortschritt berechnet. Wiederholungen nach Zeitplan fehlen noch. Jede beendete Partie lässt sich analysieren (Gewinnchance, Genauigkeit, wichtige Momente, besserer Zug). Die Bewertungen werden in der Tabelle `evals` gespeichert, die Auswertung steht in `src/core/review.ts`. Der Coach spielt mit (Tipp vor jedem Zug, zurücknehmen, zweite Chance). Seine Regeln stehen in `src/core/coach.ts` und erkennen Matt, Patt, ungedeckte Figuren, schlechten Tausch, Doppelangriff und Materialverlust. Fesselung, Spieß und überlastete Verteidiger fehlen noch, ebenso das Merken von Patzern als Übungsaufgaben. Partien gegen sieben Bots mit Uhr, Hilfen, Speichern und Nachspielen laufen als exe. Offen aus Meilenstein 2: Elo der Bots abgleichen.

**Bauen und testen:** `npm test` prüft Regeln und Stockfish, `npm run exe` baut beide exe-Dateien, `node tests/e2e/run.mjs <hilfen|stockfish|sonderfaelle|coach|analyse|raetsel|taktik|lernen|ausspielen|wiederholen|partiefehler|fortschritt|aussortieren|toene|galerie> <Bildordner> [exe]` bedient die echte App.

Jeder endet mit etwas Benutzbarem. Der nächste beginnt erst, wenn alle Punkte unter „Fertig, wenn“ stimmen.

### 0. Fundament
Node.js und Stockfish einrichten, Projekt anlegen, Design-Farben übernehmen, Hauptmenü.
**Fertig, wenn:** Das App-Fenster zeigt ein Brett, und Stockfish antwortet mit `uciok`.

### 1. Spielbar
Komplette Partie mit allen Regeln, Zugliste, Rücknahme, Aufgabe, Speichern.
**Fertig, wenn:** Rochade, En passant, Umwandlung, Patt, dreifache Wiederholung und 50-Züge-Regel stimmen und eine Partie den Neustart der App übersteht.

### 2. Passende Gegner
Gegnerauswahl mit sieben Gegnern, Schwächung, Spielweisen, alle Bedenkzeiten, Sprüche, Abgleich.
**Fertig, wenn:** Jeder Gegner in 100 Testpartien gegen den nächstschwächeren deutlich gewinnt.

### 3. Analyse und alte Partien
„Zuletzt gespielt“, Nachspielen, Partieanalyse, Zugurteile, Motive, Erklärungen, Hinweistreppe, schaltbare Hilfen, Coach-Partie mit Tipps, Rücknahme und zweiter Chance.
**Fertig, wenn:** In 50 handgeprüften Stellungen keine Erklärung sachlich falsch ist, der Coach jeden Patzer vor seiner Antwort anhält und eine Partie mit 40 Zügen in unter 30 Sekunden analysiert ist.

### 4. Tägliche Rätsel und Taktik
Aufgabenimport, Bauernweg für Rätsel, tägliche Rätsel, sechs Motive, eigene Fehler, Wiederholungsplan.
**Fertig, wenn:** Jeden Tag ohne Internet drei neue Rätsel erscheinen und ein eigener Fehler am nächsten Tag als Aufgabe wiederkommt.

### 5. Lernweg
Bauernweg mit Lerninhalten, alle Schrittarten und Einheiten 1 bis 3, danach 4 bis 6.
**Fertig, wenn:** Ein Neuling ohne Vorwissen Einheit 1 allein schafft.

### 6. Feinschliff
Wertung, Einstellungen, Töne, erster Start, Tastatur, Installer.
**Fertig, wenn:** Die App auf einem frischen Windows ohne Internet installiert werden kann und läuft.

**Erste nützliche Version:** Meilensteine 0 bis 3.

## 10. Tests

- **Regeln:** Perft-Zählungen bekannter Stellungen bestätigen die Zuggenerierung.
- **UCI-Parser:** aufgezeichnete Stockfish-Ausgaben, darunter Matt, `lowerbound` und Abbruch.
- **Coach:** je Motiv mindestens fünf Stellungen, die es enthalten, und fünf, die nur so aussehen.
- **Bedienung:** Partie spielen, App schließen, fortsetzen, analysieren, Fehler üben.

## 11. Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Coach erklärt etwas Falsches | Motive nur mit Bestätigung durch die Variante, sonst schweigen |
| Schwache Gegner wirken unmenschlich | Früh selbst testen. Falls nötig, später Maia ergänzen, eine auf Menschenpartien trainierte Engine |
| Oberfläche ruckelt bei der Analyse | Engine als eigener Prozess, höchstens 2 Threads, Ausgaben auf 10 je Sekunde begrenzen |
| Native Module passen nicht zu Electron | Erledigt: Die App kommt ohne native Module aus |
| Umfang wächst | Neue Ideen in eine Liste, erst nach Meilenstein 3 entscheiden |

## 12. Quellen

- [Stockfish: UCI-Befehle und Optionen](https://github.com/official-stockfish/Stockfish/wiki/UCI-&-Commands)
- [Stockfish 19: Ankündigung](https://lichess.org/@/StockfishNews/blog/stockfish-19-is-here/Yp2gzpWK)
- [Stockfish: Download](https://stockfishchess.org/download/)
- [Lichess: offene Datenbank](https://database.lichess.org/)
- [chessground](https://npmjs.com/package/@lichess-org/chessground) · [chessops](https://npmjs.com/package/chessops)

In Meilenstein 0 bestätigt: Elo-Grenzen 1320 bis 3190 in Stockfish 19. Noch offen: das genaue Spaltenformat der Aufgabendatei.
