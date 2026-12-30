import type { PieceKey } from './bots';

/** Ein Bild der Erklärung: Text, dazu Felder und Pfeile. Der erste Schritt zeigt die Ausgangsstellung, jeder weitere spielt einen Zug. */
export interface DemoStep { move?: string; text: string; marks?: string[]; arrows?: string[] }
export interface Motif { theme: string; name: string; piece: PieceKey; idea: string; clues: string[]; fen: string; demo: DemoStep[] }

// Reihenfolge wie in scripts/pick-puzzles.mjs. Nach den sechs Motiven folgt dort die gemischte Reihe.
export const MOTIFS: Motif[] = [
  { theme: 'fork', name: 'Gabel', piece: 'n', idea: 'Eine Figur greift zwei zugleich an',
    clues: ['Stehen zwei wertvolle Figuren ungedeckt?', 'Kann dein Springer Schach geben und dabei noch etwas angreifen?', 'Auch Dame, Bauer und König können gabeln.'],
    fen: 'r3k3/ppp2ppp/8/3N4/8/8/PPP2PPP/6K1 w - - 0 1',
    demo: [
      { text: 'Schwarz hat König und Turm auf der achten Reihe. Welches Feld greift beide an?', marks: ['e8', 'a8'] },
      { move: 'd5c7', text: 'Der Springer schlägt auf c7. Er gibt Schach und greift gleichzeitig den Turm an.', marks: ['e8', 'a8'], arrows: ['c7e8', 'c7a8'] },
      { move: 'e8d7', text: 'Der König muss aus dem Schach. Den Turm kann Schwarz nicht auch noch retten.', arrows: ['c7a8'] },
      { move: 'c7a8', text: 'Der Springer schlägt den Turm. Ein Zug, zwei Ziele, ein Turm Gewinn.' },
    ] },
  { theme: 'pin', name: 'Fesselung', piece: 'b', idea: 'Eine Figur darf nicht wegziehen',
    clues: ['Stehen zwei Figuren deines Gegners auf einer Linie?', 'Läufer, Türme und Damen können fesseln.', 'Greif die gefesselte Figur noch einmal an, am besten mit einem Bauern.'],
    fen: 'r3k3/ppp2ppp/2n5/1B6/3P4/8/PPP2PPP/6K1 w - - 0 1',
    demo: [
      { text: 'Der Läufer fesselt den Springer: Dahinter steht der König. Zöge der Springer weg, stünde der König im Schach. Das ist verboten.', marks: ['c6', 'e8'], arrows: ['b5e8'] },
      { move: 'd4d5', text: 'Jetzt greift ein Bauer den Springer an. Weglaufen darf er nicht.', marks: ['c6'], arrows: ['d5c6'] },
      { move: 'e8e7', text: 'Der König geht aus der Linie. Aber nun ist Weiß wieder am Zug.', arrows: ['d5c6'] },
      { move: 'd5c6', text: 'Der Bauer schlägt den Springer. Die Fesselung hat eine Figur gewonnen.' },
    ] },
  { theme: 'skewer', name: 'Spieß', piece: 'r', idea: 'Die wertvollere Figur steht vorn',
    clues: ['Stehen König und Dame auf einer Linie?', 'Der Spieß ist eine umgedrehte Fesselung: Vorn steht das Wertvollere.', 'Am stärksten ist er mit Schach, denn dann muss der König weichen.'],
    fen: '4q3/8/8/4k3/8/8/5PPP/R5K1 w - - 0 1',
    demo: [
      { text: 'König und Dame stehen auf derselben Linie. Welcher Zug nutzt das aus?', marks: ['e5', 'e8'] },
      { move: 'a1e1', text: 'Der Turm gibt Schach. Vorn steht der König, dahinter die Dame.', marks: ['e5', 'e8'], arrows: ['e1e8'] },
      { move: 'e5d5', text: 'Der König muss ausweichen und gibt die Linie frei.', arrows: ['e1e8'] },
      { move: 'e1e8', text: 'Der Turm schlägt die Dame.' },
    ] },
  { theme: 'discoveredAttack', name: 'Abzug', piece: 'b', idea: 'Eine Figur macht Platz für eine andere',
    clues: ['Steht eine deiner Figuren zwischen deinem Turm und einem Ziel?', 'Die Figur, die wegzieht, darf selbst auch etwas angreifen.', 'Mit Abzugsschach hat dein Gegner kaum Zeit zu reagieren.'],
    fen: 'r2qk3/pp3ppp/8/4B3/8/8/PP3PPP/4R1K1 w - - 0 1',
    demo: [
      { text: 'Der Läufer steht zwischen deinem Turm und dem schwarzen König. Zieht er weg, gibt der Turm Schach.', marks: ['e5'], arrows: ['e1e8'] },
      { move: 'e5f6', text: 'Der Läufer greift die Dame an, und der Turm dahinter gibt Schach. Der Bauer g7 darf den Läufer nicht schlagen, weil der König im Schach steht.', marks: ['d8', 'e8'], arrows: ['f6d8', 'e1e8'] },
      { move: 'e8f8', text: 'Schwarz muss sich um das Schach kümmern. Die Dame bleibt stehen.', arrows: ['f6d8'] },
      { move: 'f6d8', text: 'Der Läufer schlägt die Dame.' },
    ] },
  { theme: 'capturingDefender', name: 'Verteidiger beseitigen', piece: 'r', idea: 'Erst den Beschützer, dann die Beute',
    clues: ['Welche Figur deckt das Ziel?', 'Deckt sie nur diese eine Figur? Dann schlag sie.', 'Rechne nach: Nach dem Tausch muss die Beute frei stehen.'],
    fen: 'r5k1/5ppp/5n2/3b2B1/8/P7/1P3PPP/3R2K1 w - - 0 1',
    demo: [
      { text: 'Dein Turm möchte den Läufer auf d5 schlagen. Aber der Springer auf f6 deckt ihn.', marks: ['f6', 'd5'], arrows: ['d1d5'] },
      { move: 'g5f6', text: 'Also schlägst du zuerst den Beschützer.', marks: ['d5'], arrows: ['d1d5'] },
      { move: 'g7f6', text: 'Schwarz schlägt zurück. Jetzt deckt niemand mehr den Läufer.', marks: ['d5'], arrows: ['d1d5'] },
      { move: 'd1d5', text: 'Der Turm schlägt den Läufer. Du hast eine Figur gewonnen.' },
    ] },
  { theme: 'backRankMate', name: 'Grundreihenmatt', piece: 'k', idea: 'Die eigenen Bauern sperren den König ein',
    clues: ['Hat der König hinter seinen Bauern ein Fluchtfeld?', 'Kann dein Turm oder deine Dame auf die letzte Reihe?', 'Schütze dich selbst: Ein kleiner Bauernzug gibt deinem König Luft.'],
    fen: '6k1/5ppp/8/8/8/8/1r3PPP/4R1K1 w - - 0 1',
    demo: [
      { text: 'Der schwarze König steht hinter seinen eigenen Bauern. Nach vorn kann er nicht.', marks: ['f7', 'g7', 'h7'] },
      { move: 'e1e8', text: 'Der Turm geht auf die letzte Reihe. Der König hat kein Feld und niemand kann dazwischen. Matt!', marks: ['f7', 'g7', 'h7'], arrows: ['e8g8'] },
    ] },
];
