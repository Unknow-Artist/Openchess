import data from '../shared/puzzles.json';
import type { GameRecord } from '../shared/types';
import type { PieceKey } from './bots';
import { read, type Puzzle, type Row } from './puzzles';
import { other, replay, type Snapshot } from './rules';

/** Eine Seite einer Lektion. Ohne `fen` und `line` geht es mit der Stellung der vorigen Seite weiter (nach dem ersten Zug aus `move` und `reply`). */
export interface Page {
  text: string; fen?: string; /** Züge ab der Grundstellung */ line?: string;
  marks?: string[]; arrows?: string[];
  /** Richtige Züge, der erste ist die Hauptlösung. Ohne `move` wird nur gelesen. */
  move?: string[]; reply?: string; good?: string; wrong?: Record<string, string>;
}
export interface Question { fen: string; ask: string; options: { text: string; move?: string }[]; right: number; why: string }
export type GameGoal = 'win' | 'material' | 'castle' | 'lead';
export interface Playout { fen: string; bot: string; goal: 'mate' | 'promote'; task: string; seconds?: number }
export type LearnStep = { id: string; kind: string; title: string; about: string } & (
  | { type: 'lesson'; pages: Page[] } | { type: 'quiz'; questions: Question[] } | { type: 'fields' } | { type: 'taps' } | { type: 'puzzles'; set: number }
  | { type: 'mistakes'; opening: boolean; /** Nur Taktik, keine einfach eingestellten Figuren */ tactic?: boolean } | { type: 'game'; bot: string; goal: GameGoal } | ({ type: 'playout' } & Playout));

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MATE = [{ text: 'Matt' }, { text: 'Patt' }, { text: 'Weder noch' }], WIN = [{ text: 'Weiß gewinnt' }, { text: 'Remis' }];
const MOTIV = [{ text: 'Gabel' }, { text: 'Fesselung' }, { text: 'Spieß' }], BISHOP = [{ text: 'Guter Läufer' }, { text: 'Schlechter Läufer' }];
const two = (a: [string, string], b: [string, string]) => [a, b].map(([text, move]) => ({ text, move }));

const lesson = (id: string, title: string, about: string, pages: Page[], kind = 'Lektion'): LearnStep => ({ id, kind, title, about, type: 'lesson', pages });
const quiz = (id: string, title: string, about: string, questions: Question[]): LearnStep => ({ id, kind: 'Quiz', title, about, type: 'quiz', questions });
const puzzles = (id: string, title: string, about: string, set: number): LearnStep => ({ id, kind: 'Rätsel', title, about, type: 'puzzles', set });

export const LEARN: { title: string; piece: PieceKey; rank: string; /** Zweite Runde: ein neuer Bauer läuft los */ second?: boolean; steps: LearnStep[] }[] = [
  { title: 'Die ersten Schritte', piece: 'n', rank: 'Springer', steps: [
    lesson('figuren', 'So ziehen die Figuren', 'Schlag mit jeder Figur einmal zu.', [
      { fen: '7k/8/8/3p4/8/8/8/K2R4 w - - 0 1', text: 'Der Turm zieht geradeaus, so weit er will. Schlag mit ihm den Bauern.', move: ['d1d5'], good: 'Genau. Geradeaus heißt auch seitwärts und rückwärts.' },
      { fen: '7k/8/8/6p1/8/8/8/K1B5 w - - 0 1', text: 'Der Läufer zieht schräg. Er bleibt immer auf seiner Feldfarbe. Schlag den Bauern.', move: ['c1g5'], good: 'Richtig, einmal quer über das Brett.' },
      { fen: '7k/8/1p6/8/8/8/8/K5Q1 w - - 0 1', text: 'Die Dame kann beides: geradeaus und schräg. Sie ist die stärkste Figur. Schlag den Bauern.', move: ['g1b6'], good: 'Sehr gut.' },
      { fen: '7k/8/8/8/3p4/3PPP2/4N3/K7 w - - 0 1', text: 'Der Springer geht zwei Felder geradeaus und eins zur Seite. Nur er darf über andere Figuren springen. Schlag mit ihm den Bauern.', move: ['e2d4'], good: 'Hopp! Die eigenen Bauern stören ihn nicht.', wrong: { e3d4: 'Das geht auch, aber hier soll der Springer springen.' } },
      { fen: '7k/8/8/8/8/3p4/4P3/K7 w - - 0 1', text: 'Der Bauer zieht geradeaus nach vorn, am Anfang auch zwei Felder. Schlagen darf er aber nur schräg. Schlag den schwarzen Bauern.', move: ['e2d3'], good: 'Genau: geradeaus ziehen, schräg schlagen.' },
      { fen: '7k/8/8/8/8/2p5/2K5/8 w - - 0 1', text: 'Der König geht ein Feld weit in jede Richtung. Schlag den Bauern.', move: ['c2c3'], good: 'Der König darf alles, nur nicht auf ein angegriffenes Feld.' },
    ]),
    { id: 'felder', kind: 'Spiel', title: 'Finde die Felder a1 bis h8', about: 'Zehn Felder, so schnell du kannst.', type: 'fields' },
    lesson('schach', 'Schach und Matt', 'Was der König darf und wann es vorbei ist.', [
      { fen: '4k3/8/8/8/8/8/3R4/K7 w - - 0 1', text: 'Greifst du den König an, heißt das Schach. Gib Schach, ohne deinen Turm zu verlieren.', move: ['d2e2'], good: 'Schach! Der König muss jetzt reagieren.', wrong: { d2d8: 'Das ist zwar Schach, aber der König schlägt deinen Turm.' } },
      { fen: '4r2k/8/8/8/8/8/3P1P2/3QKB2 w - - 0 1', text: 'Jetzt steht dein König im Schach. Es gibt drei Auswege: weglaufen, den Angreifer schlagen oder etwas dazwischenstellen. Hier geht nur eins davon.', arrows: ['e8e1'], move: ['f1e2'], good: 'Genau, eine Figur dazwischen stoppt das Schach.', wrong: { d1e2: 'Das stoppt das Schach, aber der Turm schlägt deine Dame. Nimm eine billigere Figur.' } },
      { fen: '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', text: 'Gibt es keinen Ausweg, ist es Matt und die Partie ist gewonnen. Setz den König matt.', move: ['e1e8'], good: 'Matt! Der König hat kein Feld, und niemand kann helfen.' },
      { fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', text: 'Vorsicht, das ist Patt: Schwarz ist am Zug, steht nicht im Schach und hat trotzdem keinen erlaubten Zug. Dann ist es Remis, auch wenn Weiß viel stärker ist.', marks: ['h8'] },
    ]),
    puzzles('matt1', 'Matt in einem Zug', 'Fünf leichte Mattaufgaben.', 0),
    lesson('sonderzuege', 'Rochade und Umwandlung', 'Die besonderen Züge.', [
      { fen: 'r3k2r/pppqbppp/2npbn2/4p3/4P3/2NPBN2/PPPQBPPP/R3K2R w KQkq - 0 1', text: 'Bei der Rochade ziehen König und Turm zusammen. Der König geht zwei Felder zur Seite. Rochiere kurz, also nach rechts.', move: ['e1g1'], good: 'Der König steht sicher, und der Turm ist im Spiel.', wrong: { e1c1: 'Das war die lange Rochade. Versuch die kurze Seite.' } },
      { fen: 'r3k2r/pppqbppp/2npbn2/4p3/4P3/2NPBN2/PPPQBPPP/R3K2R w KQkq - 0 1', text: 'Auf der anderen Seite geht es auch. Rochiere lang.', move: ['e1c1'], good: 'Auch hier geht der König genau zwei Felder.', wrong: { e1g1: 'Das war die kurze Rochade. Jetzt bitte zur anderen Seite.' } },
      { fen: '4kr2/8/8/8/8/8/8/4K2R w K - 0 1', text: 'Hier ist die Rochade verboten: Der schwarze Turm greift f1 an, und der König darf nicht über ein angegriffenes Feld ziehen. König und Turm dürfen sich vorher auch nicht bewegt haben.', marks: ['f1'], arrows: ['f8f1'] },
      { fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1', text: 'Erreicht ein Bauer die letzte Reihe, wird er umgewandelt. Mach ihn zur Dame.', move: ['a7a8q'], good: 'Aus dem kleinen Bauern ist eine Dame geworden.', wrong: { a7a8r: 'Möglich, aber die Dame ist stärker.', a7a8b: 'Möglich, aber die Dame ist stärker.', a7a8n: 'Möglich, aber die Dame ist stärker.' } },
      { fen: '7k/8/8/3pP3/8/8/8/K7 w - d6 0 1', text: 'Schwarz hat gerade d7-d5 gespielt und ist an deinem Bauern vorbeigezogen. Du darfst ihn trotzdem schräg schlagen, aber nur sofort. Das heißt „en passant“.', arrows: ['d7d5'], move: ['e5d6'], good: 'Der schwarze Bauer verschwindet, obwohl du auf d6 gelandet bist.' },
    ]),
    quiz('mattpatt', 'Matt oder Patt?', 'Schwarz ist immer am Zug.', [
      { fen: '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', ask: 'Schwarz ist am Zug. Was ist das?', options: MATE, right: 0, why: 'Der König steht im Schach. Die Dame ist gedeckt, und jedes andere Feld ist angegriffen.' },
      { fen: 'k7/2Q5/1K6/8/8/8/8/8 b - - 0 1', ask: 'Schwarz ist am Zug. Was ist das?', options: MATE, right: 1, why: 'Der König steht nicht im Schach, hat aber kein Feld. Das ist Patt und damit Remis.' },
      { fen: '4R1k1/5pp1/8/8/8/8/8/K7 b - - 0 1', ask: 'Schwarz ist am Zug. Was ist das?', options: MATE, right: 2, why: 'Es ist nur Schach. Der König kann nach h7 entkommen.' },
      { fen: 'R5k1/5ppp/8/8/8/8/8/K7 b - - 0 1', ask: 'Schwarz ist am Zug. Was ist das?', options: MATE, right: 0, why: 'Die eigenen Bauern versperren dem König den Weg. Matt auf der Grundreihe.' },
      { fen: '7k/7P/6K1/8/8/8/8/8 b - - 0 1', ask: 'Schwarz ist am Zug. Was ist das?', options: MATE, right: 1, why: 'Der Bauer greift g8 an, dein König g7 und h7. Der schwarze König steht nicht im Schach: Patt.' },
    ]),
    puzzles('schlagen', 'Schlage die richtige Figur', 'Irgendwo steht etwas umsonst herum.', 1),
    { id: 'emil', kind: 'Partie', title: 'Gewinne gegen Emil', about: 'Deine erste ganze Partie. Hinweise und Zurücknehmen sind erlaubt.', type: 'game', bot: 'emil', goal: 'win' },
  ] },
  { title: 'Nichts mehr verschenken', piece: 'b', rank: 'Läufer', steps: [
    lesson('ungedeckt', 'Ungedeckte Figuren', 'Was frei steht, geht verloren.', [
      { fen: 'r5k1/5ppp/8/3n4/8/7P/5PP1/3R2K1 w - - 0 1', text: 'Der schwarze Springer ist ungedeckt: Keine schwarze Figur kann zurückschlagen. Nimm ihn mit.', move: ['d1d5'], good: 'Eine ganze Figur, einfach so.' },
      { fen: 'r5k1/5ppp/4p3/3n4/8/7P/5PP1/3R2K1 w - - 0 1', text: 'Jetzt deckt der Bauer e6 den Springer. Schlägst du trotzdem, schlägt der Bauer zurück. Dann hast du einen Turm für einen Springer gegeben, das ist ein schlechter Tausch.', arrows: ['e6d5'], marks: ['d5'] },
      { fen: '1r4k1/5ppp/2b5/8/4N3/7P/5PP1/R5K1 w - - 0 1', text: 'Nun ist dein Springer angegriffen. Du kannst ihn wegziehen oder decken. Deck ihn mit dem Turm.', arrows: ['c6e4'], move: ['a1e1'], good: 'Schlägt der Läufer jetzt, schlägt dein Turm zurück.', wrong: { a1a4: 'Dort schlägt der Läufer deinen Turm.' } },
      { fen: '7k/8/8/8/8/8/8/K7 w - - 0 1', text: 'So viel sind die Figuren etwa wert: Bauer 1, Springer 3, Läufer 3, Turm 5, Dame 9. Tausche nur, wenn du mindestens genauso viel zurückbekommst.' },
    ]),
    { id: 'haengend', kind: 'Spiel', title: 'Finde die hängende Figur', about: 'Sechs Stellungen aus echten Partien.', type: 'taps' },
    puzzles('zaehlen', 'Angreifer zählen', 'Zähle Angreifer und Verteidiger, dann schlag zu.', 2),
    quiz('sicher', 'Welcher Zug ist sicher?', 'Einer der beiden Züge verliert Material.', [
      { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', ask: 'Welcher Zug ist sicher?', options: two(['Lb5', 'f1b5'], ['Sxe5', 'f3e5']), right: 0, why: 'Der Bauer e5 ist vom Springer c6 gedeckt. Sxe5 kostet einen Springer für einen Bauern.' },
      { fen: 'r1bqkbnr/pppp1pp1/2n4p/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4', ask: 'Welcher Zug ist sicher?', options: two(['Sg5', 'f3g5'], ['0-0', 'e1g1']), right: 1, why: 'Auf g5 schlägt der Bauer h6 deinen Springer. Die Rochade bringt deinen König in Sicherheit.' },
      { fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3', ask: 'Welcher Zug ist sicher?', options: two(['Dxf7+', 'h5f7'], ['Lc4', 'f1c4']), right: 1, why: 'Auf f7 schlägt der König deine Dame, denn niemand deckt sie. Mit Lc4 bekommt sie Unterstützung.' },
      { fen: '6k1/pp2qppp/2p5/3p4/8/8/PP3PPP/3Q2K1 w - - 0 1', ask: 'Welcher Zug ist sicher?', options: two(['h3', 'h2h3'], ['Dxd5', 'd1d5']), right: 0, why: 'Der Bauer d5 ist von c6 gedeckt. Dame gegen Bauer ist ein furchtbarer Tausch. Außerdem gibt h3 deinem König Luft.' },
    ]),
    lesson('drohungen', 'Drohungen erkennen', 'Frag dich nach jedem Zug: Was will mein Gegner?', [
      { fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', text: 'Du spielst Schwarz. Dame und Läufer zielen beide auf f7: Weiß droht Matt. Wehr das ab.', arrows: ['h5f7', 'c4f7'], move: ['g7g6', 'd8e7', 'd8f6'], good: 'Gesehen und abgewehrt!', wrong: { g8f6: 'Das greift die Dame an, aber Dxf7 ist dann sofort matt.' } },
      { fen: 'r1bqkbnr/pppp1p1p/2n3p1/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 1 4', text: 'Weiß gibt nicht auf: Die Dame zielt von f3 wieder auf f7. Was jetzt?', arrows: ['f3f7', 'c4f7'], move: ['g8f6', 'd8f6', 'd8e7'], good: 'Die Linie ist zu oder f7 ist gedeckt. Weiß hat die Dame zu früh herausgebracht.' },
      { fen: '1r4k1/5ppp/8/4N3/8/8/5PPP/6K1 w - - 0 1', text: 'Jetzt spielst du Weiß. Der schwarze Turm will nach b1, und das wäre Matt auf der Grundreihe. Gib deinem König Luft.', arrows: ['b8b1'], move: ['h2h3', 'g2g3', 'h2h4', 'g2g4', 'f2f3', 'f2f4', 'g1f1'], good: 'Jetzt hat dein König einen Ausweg.' },
    ]),
    puzzles('abwehr', 'Wehre die Drohung ab', 'Hier geht es ums Verteidigen.', 3),
    { id: 'rueckblick', kind: 'Rückblick', title: 'Übe zwei Fehler aus deinen Partien', about: 'Openchess sucht in deinen letzten Partien nach Fehlern.', type: 'mistakes', opening: false },
    { id: 'nora', kind: 'Partie', title: 'Verliere keine Figur gegen Nora', about: 'Nach 15 Zügen darf dir keine Figur fehlen. Oder du gewinnst schon vorher.', type: 'game', bot: 'nora', goal: 'material' },
  ] },
  { title: 'Gut aus der Eröffnung', piece: 'r', rank: 'Turm', steps: [
    lesson('regeln', 'Drei Regeln für den Anfang', 'Zentrum, Entwicklung, Rochade.', [
      { fen: START, text: 'Regel 1: Nimm dir das Zentrum. Zieh einen der beiden mittleren Bauern zwei Felder vor.', marks: ['d4', 'e4', 'd5', 'e5'], move: ['e2e4', 'd2d4'], good: 'Damit haben auch Dame und Läufer Platz.' },
      { line: 'e2e4 e7e5', text: 'Regel 2: Bring deine Figuren ins Spiel, zuerst die Springer. Am besten greifst du dabei gleich etwas an.', move: ['g1f3', 'b1c3'], good: 'Ein Springer in der Mitte hat viel mehr Felder als am Rand.' },
      { line: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6', text: 'Regel 3: Bring deinen König früh in Sicherheit. Rochiere.', move: ['e1g1'], good: 'König sicher, Turm im Spiel. So fängt eine gute Partie an.' },
      { line: 'e2e4 e7e5 d1h5 b8c6 f1c4 g7g6', text: 'Und das lieber nicht: Die Dame kommt sehr früh heraus. Jetzt wird sie angegriffen und muss wieder laufen. Währenddessen entwickelt sich dein Gegner.', arrows: ['g6h5'], marks: ['h5'] },
    ]),
    quiz('zuerst', 'Welche Figur zuerst?', 'Ein Zug folgt den drei Regeln, der andere nicht.', [
      { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', ask: 'Was ist besser?', options: two(['Ke2', 'e1e2'], ['Sf3', 'g1f3']), right: 1, why: 'Der Springer kommt ins Spiel und greift e5 an. Mit Ke2 verbaust du dir die Rochade und stellst deine eigenen Figuren zu.' },
      { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', ask: 'Was ist besser?', options: two(['Lc4', 'f1c4'], ['g4', 'g2g4']), right: 0, why: 'Der Läufer kommt heraus und macht den Weg für die Rochade frei. g4 entwickelt nichts und schwächt deinen König.' },
      { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', ask: 'Was ist besser?', options: two(['Lxf7+', 'c4f7'], ['d3', 'd2d3']), right: 1, why: 'd3 deckt e4 und öffnet deinem anderen Läufer den Weg. Lxf7+ gibt einen Läufer für einen Bauern her.' },
      { fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', ask: 'Schwarz greift e4 an. Was ist besser?', options: two(['exd5', 'e4d5'], ['g4', 'g2g4']), right: 0, why: 'Du schlägst einfach. Holt die schwarze Dame den Bauern zurück, greifst du sie mit Sc3 an. g4 schwächt nur deinen König.' },
    ]),
    lesson('italienisch', 'Italienische Partie', 'Ein einfacher und starker Anfang mit Weiß.', [
      { fen: START, text: 'Los geht es mit dem Königsbauern: zwei Felder vor.', move: ['e2e4'], reply: 'e7e5', good: 'Schwarz macht es dir nach.' },
      { text: 'Entwickle den Königsspringer und greif dabei e5 an.', move: ['g1f3'], reply: 'b8c6', good: 'Schwarz deckt den Bauern.' },
      { text: 'Jetzt der Läufer auf seine Lieblingsdiagonale. Er schaut auf f7, den schwächsten Punkt von Schwarz.', marks: ['f7'], move: ['f1c4'], reply: 'f8c5', good: 'Das ist die Italienische Partie.' },
      { text: 'Bereite d4 vor: Stell den c-Bauern ein Feld nach vorn.', move: ['c2c3'], reply: 'g8f6', good: 'Schwarz greift deinen Bauern e4 an.' },
      { text: 'Deck e4 mit dem d-Bauern.', move: ['d2d3'], reply: 'd7d6', good: 'Alles ist gedeckt.' },
      { text: 'Was fehlt noch? Richtig, der König.', move: ['e1g1'], good: 'Fertig! Diese sechs Züge kannst du in fast jeder Partie mit 1. e4 e5 spielen.' },
    ]),
    puzzles('eroeffnungsfehler', 'Bestrafe den Eröffnungsfehler', 'Dein Gegner hat früh danebengegriffen.', 4),
    lesson('morphy', 'Rate die Züge von Paul Morphy', 'Die „Opernpartie“, Paris 1858. Du spielst Weiß.', [
      { line: 'e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5', text: 'Morphy spielte diese Partie gegen zwei Gegner in einer Opernloge. Nach fünf Zügen entwickelt er den Läufer und droht Matt auf f7.', move: ['f1c4'], reply: 'g8f6', good: 'Schwarz verstellt der Dame den Weg.' },
      { text: 'Die Dame macht einen Doppelangriff: auf f7 und auf b7.', marks: ['f7', 'b7'], move: ['f3b3'], reply: 'd8e7', good: 'Schwarz deckt f7, verstellt aber seinen eigenen Läufer.' },
      { text: 'Den Bauern b7 könnte Morphy nehmen. Er entwickelt lieber den Springer.', move: ['b1c3'], reply: 'c7c6', good: 'Jede Figur soll mitspielen.', wrong: { b3b7: 'Auch gut! Aber Morphy wollte schneller entwickeln.' } },
      { text: 'Der letzte Läufer kommt und fesselt den Springer f6.', move: ['c1g5'], reply: 'b7b5', good: 'Schwarz greift den Läufer c4 an. Zurückziehen?' },
      { text: 'Nein! Morphy opfert den Springer, um Linien zu öffnen.', move: ['c3b5'], reply: 'c6b5', good: 'Der schwarze König steht noch in der Mitte.' },
      { text: 'Schlag mit Schach zurück.', move: ['c4b5'], reply: 'b8d7', good: 'Der Springer d7 ist jetzt gefesselt.' },
      { text: 'Bring König und Turm in einem Zug ins Spiel. Der Turm schaut dann auf d7.', marks: ['d7'], move: ['e1c1'], reply: 'a8d8', good: 'Schwarz verteidigt d7, so gut es geht.' },
      { text: 'Beseitige den Verteidiger!', move: ['d1d7'], reply: 'd8d7', good: 'Und der nächste Turm steht bereit.' },
      { text: 'Hol den anderen Turm dazu. Der Turm d7 ist gefesselt und kann nicht weg.', move: ['h1d1'], reply: 'e7e6', good: 'Alle weißen Figuren greifen an.' },
      { text: 'Schlag auf d7 mit dem Läufer.', move: ['b5d7'], reply: 'f6d7', good: 'Jetzt kommt der berühmteste Zug der Partie.' },
      { text: 'Opfere die Dame! Wohin?', move: ['b3b8'], reply: 'd7b8', good: 'Der Springer muss schlagen, und die d-Linie ist offen.' },
      { text: 'Setz matt.', move: ['d1d8'], good: 'Matt mit den letzten beiden Figuren. Alle anderen hat Morphy für Tempo gegeben.' },
    ], 'Meisterpartie'),
    lesson('damengambit', 'Damengambit', 'Der andere große Anfang mit Weiß.', [
      { fen: START, text: 'Diesmal zieht der Damenbauer zwei Felder vor.', move: ['d2d4'], reply: 'd7d5', good: 'Schwarz hält dagegen.' },
      { text: 'Greif d5 von der Seite an: Biete deinen c-Bauern an.', move: ['c2c4'], reply: 'e7e6', good: 'Schwarz deckt lieber. Nimmt Schwarz den Bauern, bekommst du das Zentrum und holst ihn dir meistens zurück.' },
      { text: 'Der Damenspringer erhöht den Druck auf d5.', move: ['b1c3'], reply: 'g8f6', good: 'Zwei Angreifer, zwei Verteidiger.' },
      { text: 'Fessle den Springer f6 mit dem Läufer.', move: ['c1g5'], reply: 'f8e7', good: 'Schwarz löst die Fesselung.' },
      { text: 'Mach dem anderen Läufer den Weg frei.', move: ['e2e3'], reply: 'e8g8', good: 'Schwarz hat rochiert.' },
      { text: 'Und der zweite Springer kommt auf sein bestes Feld.', move: ['g1f3'], good: 'Eine starke Stellung. Jetzt noch Ld3 und die kurze Rochade.' },
    ]),
    { id: 'eigene-eroeffnung', kind: 'Rückblick', title: 'Deine eigenen Eröffnungen', about: 'Fehler aus deinen ersten zehn Zügen.', type: 'mistakes', opening: true },
    { id: 'jonas', kind: 'Partie', title: 'Rochiere bis Zug 10 gegen Jonas', about: 'Das Ziel ist die Rochade. Gewinnen darfst du natürlich auch.', type: 'game', bot: 'jonas', goal: 'castle' },
  ] },
  { title: 'Das Endspiel gewinnen', piece: 'q', rank: 'Dame', steps: [
    lesson('damenmatt', 'Matt mit der Dame', 'König und Dame gegen den nackten König.', [
      { fen: '8/8/8/4k3/8/8/1K6/7Q w - - 0 1', text: 'Allein kann die Dame nicht mattsetzen, aber sie kann einsperren. Stell sie einen Springerzug vom König entfernt hin.', marks: ['f3', 'c6'], move: ['h1f3', 'h1c6'], good: 'Der König hat jetzt viel weniger Platz. Folge ihm so bis an den Rand.' },
      { fen: '4k3/8/8/2Q5/4K3/8/8/8 w - - 0 1', text: 'Der schwarze König steht am Rand, und die Dame hält ihn dort. Jetzt kommt dein König dazu. Geh ihm direkt entgegen.', marks: ['e6'], move: ['e4e5'], good: 'Die Dame hält fest, der König läuft heran.' },
      { fen: '7k/4Q3/5K2/8/8/8/8/8 w - - 0 1', text: 'Setz matt. Aber pass auf Patt auf!', move: ['e7g7'], good: 'Matt! Dein König deckt die Dame.', wrong: { e7f7: 'Das wäre Patt! Der König steht nicht im Schach und hat kein Feld.' } },
      { fen: '4k3/8/4K3/8/8/8/8/Q7 w - - 0 1', text: 'Stehen sich die Könige gegenüber, reicht ein Schach am Rand. Setz matt.', move: ['a1a8', 'a1h8'], good: 'Matt. Dein König nimmt alle drei Felder davor.' },
    ]),
    lesson('turmmatt', 'Matt mit dem Turm', 'Mit dem Turm dauert es länger, die Idee ist gleich.', [
      { fen: '8/8/8/3k4/8/8/4K3/R7 w - - 0 1', text: 'Der Turm zieht einen Zaun: Über seine Reihe kommt der König nicht. Sperr ihn oben ein.', move: ['a1a4'], good: 'Der schwarze König kommt nicht mehr nach unten.' },
      { fen: '5k2/8/4K3/8/8/8/8/6R1 w - - 0 1', text: 'Der schwarze König steht am Rand und hat nur noch das Feld e8. Mach einen Wartezug: Zieh den Turm ein Feld nach vorn.', marks: ['e8'], move: ['g1g2'], reply: 'f8e8', good: 'Schwarz muss ziehen, und jetzt stehen sich die Könige gegenüber.' },
      { text: 'Jetzt nimmt dein König alle Felder davor. Setz matt.', move: ['g2g8'], good: 'Matt mit dem Turm! Zaun, Wartezug, Matt.' },
    ]),
    { id: 'uhr', kind: 'Spiel', title: 'Matt gegen die Uhr', about: 'König und Dame gegen König. Du hast zwei Minuten.', type: 'playout', fen: '8/8/8/3k4/8/8/8/K5Q1 w - - 0 1', bot: 'stockfish', goal: 'mate', task: 'Setz matt, bevor deine Zeit abläuft. Kein Patt!', seconds: 120 },
    lesson('koenig', 'Der König hilft mit', 'Im Endspiel ist der König eine starke Figur.', [
      { fen: '8/4k3/8/4K3/8/8/4P3/8 w - - 0 1', text: 'Die Könige stehen sich gegenüber, das heißt Opposition. Wer jetzt ziehen muss, gibt nach. Zieh deinen Bauern nur ein Feld, dann ist Schwarz dran.', marks: ['e7', 'e5'], move: ['e2e3'], reply: 'e7d7', good: 'Der schwarze König musste ausweichen.' },
      { text: 'Weicht er nach links aus, gehst du rechts vorbei.', move: ['e5f6'], reply: 'd7e8', good: 'Dein König steht jetzt vor dem Bauern. Das ist wichtig.' },
      { text: 'Stell dich wieder direkt gegenüber.', move: ['f6e6'], good: 'Jetzt läuft dein Bauer sicher durch. Merke: König nach vorn, Bauer hinterher.' },
    ]),
    puzzles('bauernendspiel', 'Bauernendspiele', 'Wenige Figuren, aber jeder Zug zählt.', 5),
    quiz('remis', 'Gewonnen oder Remis?', 'Schau genau hin, wer am Zug ist.', [
      { fen: '7k/8/8/P7/8/8/8/K7 b - - 0 1', ask: 'Schwarz ist am Zug. Holt der König den Bauern ein?', options: WIN, right: 0, why: 'Nein. Der Bauer braucht drei Züge, der König ist viel zu weit weg.' },
      { fen: '8/8/8/P2k4/8/8/8/7K b - - 0 1', ask: 'Schwarz ist am Zug. Holt der König den Bauern ein?', options: WIN, right: 1, why: 'Ja. Der König geht nach c6 und fängt den Bauern ab.' },
      { fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', ask: 'Weiß ist am Zug.', options: WIN, right: 0, why: 'Dein König steht schon auf der sechsten Reihe vor dem Bauern. Das gewinnt immer, egal wer am Zug ist.' },
      { fen: 'k7/8/K7/P7/8/8/8/8 w - - 0 1', ask: 'Weiß ist am Zug.', options: WIN, right: 1, why: 'Bei einem Randbauern sitzt der König in der Ecke und geht nie weg. Entweder Remis oder Patt.' },
      { fen: '8/8/3k4/8/8/3K4/3B4/8 w - - 0 1', ask: 'Weiß ist am Zug.', options: WIN, right: 1, why: 'Mit nur einem Läufer kann man nicht mattsetzen.' },
    ]),
    { id: 'durchbringen', kind: 'Ausspielen', title: 'Bring den Bauern durch', about: 'Gegen den vollen Stockfish. Die Stellung ist gewonnen.', type: 'playout', fen: '8/4k3/8/4K3/8/8/4P3/8 w - - 0 1', bot: 'stockfish', goal: 'promote', task: 'Mach aus deinem Bauern eine Dame, die nicht gleich geschlagen wird. Denk an die Opposition.' },
    { id: 'mila', kind: 'Partie', title: 'Gewinne ein Endspiel gegen Mila', about: 'Du hast einen Turm mehr. Setz sie matt.', type: 'playout', fen: '6k1/5pp1/7p/8/8/8/R4PPP/6K1 w - - 0 1', bot: 'mila', goal: 'mate', task: 'Du hast einen Turm mehr. Hol die Bauern ab, mach eine Dame und setz matt.' },
  ] },
  { title: 'Taktik im Spiel', piece: 'n', rank: 'Springer', second: true, steps: [
    lesson('checkliste', 'Schach, Schlagen, Drohen', 'Drei Fragen, die du dir vor jedem Zug stellst.', [
      { fen: '6k1/5pp1/7p/r7/8/8/5PPP/3Q2K1 w - - 0 1', text: 'In einer Partie sagt dir niemand, dass es eine Taktik gibt. Deshalb fragst du dich vor jedem Zug drei Dinge. Frage 1: Welche Schachs habe ich? Eines davon gewinnt hier einen Turm.', move: ['d1d8'], good: 'Schach und Angriff auf den Turm a5 zugleich.' },
      { fen: 'r5k1/5ppp/5n2/3b2B1/8/6NP/5PP1/3R2K1 w - - 0 1', text: 'Frage 2: Was kann ich schlagen? Der Springer f6 deckt den Läufer d5. Beseitige den Verteidiger.', marks: ['d5'], arrows: ['f6d5'], move: ['g5f6'], good: 'Schlägt Schwarz zurück, nimmst du den Läufer d5. Rettet Schwarz den Läufer, bist du einen Springer voraus.', wrong: { d1d5: 'Der Springer deckt den Läufer und schlägt deinen Turm.' } },
      { fen: 'r5k1/p1q1bppp/1p6/8/8/3B4/PP2QPPP/3R2K1 w - - 0 1', text: 'Frage 3: Was kann ich drohen? Such ein Feld, von dem deine Dame zwei Dinge auf einmal droht.', marks: ['h7', 'a8'], move: ['e2e4'], good: 'Du drohst Matt auf h7 und greifst den Turm a8 an. Beides kann Schwarz nicht abwehren.' },
      { fen: '6rk/6pp/8/4N3/6q1/8/5PPP/6K1 w - - 0 1', text: 'Jetzt ohne Hilfe. Du kannst die Dame schlagen. Aber geh die drei Fragen der Reihe nach durch.', move: ['e5f7'], good: 'Matt! Wer zuerst nach Schachs sucht, übersieht so etwas nicht.', wrong: { e5g4: 'Das gewinnt die Dame, aber es gibt etwas noch Besseres. Welche Schachs hast du?' } },
    ]),
    puzzles('gemischt', 'Welches Motiv ist es?', 'Gabel, Fesselung, Spieß und mehr, ohne Ansage.', 6),
    lesson('vorbereiten', 'Taktik vorbereiten', 'Hinlenken und Ablenken.', [
      { fen: '6k1/3q1ppp/8/3N4/8/8/5PPP/2R3K1 w - - 0 1', text: 'Dein Springer könnte auf e7 Schach geben, aber die Dame deckt das Feld. Lenk sie mit einem Turmopfer auf ein schlechtes Feld.', marks: ['e7'], move: ['c1c8'], reply: 'd7c8', good: 'Schwarz muss schlagen, sonst ist es matt. Das heißt Hinlenkung.' },
      { text: 'Jetzt stehen König und Dame genau richtig. Gib die Gabel.', move: ['d5e7'], reply: 'g8f8', good: 'Schach und Angriff auf die Dame.' },
      { text: 'Hol dir die Dame.', move: ['e7c8'], good: 'Ein Turm investiert, eine Dame gewonnen.' },
      { fen: '6k1/3q1ppp/7n/8/8/8/2Q2PPP/4R1K1 w - - 0 1', text: 'Nur die schwarze Dame verhindert Te8 matt. Lenk sie ab: Stell deine Dame direkt neben sie.', marks: ['e8'], arrows: ['d7e8'], move: ['c2c7'], good: 'Schlägt sie, ist Te8 matt. Bleibt sie stehen, schlägst du sie. Das heißt Ablenkung.', wrong: { c2a4: 'Gute Idee, aber von a4 aus deckt die schwarze Dame das Feld e8 immer noch.', e1e8: 'Noch deckt die Dame e8 und schlägt deinen Turm.' } },
    ]),
    quiz('motiv', 'Gabel, Fesselung oder Spieß?', 'Weiß ist am Zug und gewinnt Material. Womit?', [
      { fen: 'r3k2r/pp3ppp/8/1N6/8/8/PP3PPP/3RK3 w - - 0 1', ask: 'Weiß ist am Zug. Womit gewinnst du Material?', options: MOTIV, right: 0, why: 'Sc7+ greift den König und den Turm a8 gleichzeitig an.' },
      { fen: '8/1q4pp/8/3k4/8/8/5P1P/4KB2 w - - 0 1', ask: 'Weiß ist am Zug. Womit gewinnst du Material?', options: MOTIV, right: 2, why: 'Lg2+ greift den König an. Er muss weg, und dahinter fällt die Dame auf b7.' },
      { fen: '4k3/pp3ppp/4n3/8/5P2/8/PP4PP/4R1K1 w - - 0 1', ask: 'Weiß ist am Zug. Womit gewinnst du Material?', options: MOTIV, right: 1, why: 'Der Springer e6 ist durch deinen Turm gefesselt. Mit f5 greifst du ihn an, und er kann nicht weg.' },
      { fen: '4k3/pp3ppp/3r1n2/8/3PP3/2N5/PP3PPP/3R2K1 w - - 0 1', ask: 'Weiß ist am Zug. Womit gewinnst du Material?', options: MOTIV, right: 0, why: 'Auch ein Bauer kann eine Gabel geben: e5 greift Turm und Springer an.' },
    ]),
    puzzles('ablenken', 'Ablenken und hinlenken', 'Zwing eine Figur auf das falsche Feld.', 7),
    lesson('reti', 'Rate die Züge von Richard Réti', 'Réti gegen Tartakower, Wien 1910. Du spielst Weiß.', [
      { line: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 d1d3 e7e5 d4e5 d8a5', text: 'Schwarz gibt Schach und will den Bauern e5 zurückholen. Stell den Läufer dazwischen und entwickle ihn dabei.', move: ['c1d2'], reply: 'a5e5', good: 'Schwarz hat den Bauern zurück, aber der König steht noch in der Mitte.' },
      { text: 'Bring König und Turm in einem Zug auf gute Felder. Dass dein Springer e4 hängt, stört dich nicht.', marks: ['d8'], move: ['e1c1'], reply: 'f6e4', good: 'Schwarz greift zu. Jetzt die drei Fragen: Welche Schachs hast du?' },
      { text: 'Opfere die Dame und lenk den König auf d8.', move: ['d3d8'], reply: 'e8d8', good: 'Der König muss schlagen.' },
      { text: 'Zieh den Läufer so weg, dass Turm und Läufer gleichzeitig Schach geben.', move: ['d2g5'], reply: 'd8c7', good: 'Ein Doppelschach! Da hilft nur weglaufen.' },
      { text: 'Setz matt.', move: ['g5d8'], good: 'Matt nach elf Zügen, und das gegen einen Weltklassespieler.' },
    ], 'Meisterpartie'),
    { id: 'eigene-taktik', kind: 'Rückblick', title: 'Taktik in deinen Partien', about: 'Doppelangriffe, Fesselungen und verpasste Chancen aus deinen letzten Partien.', type: 'mistakes', opening: false, tactic: true },
    { id: 'jonas-taktik', kind: 'Partie', title: 'Gewinne eine Figur gegen Jonas', about: 'Du brauchst drei Punkte Vorsprung, wenn du am Zug bist. Bauer 1, Springer und Läufer 3, Turm 5, Dame 9.', type: 'game', bot: 'jonas', goal: 'lead' },
  ] },
  { title: 'Einen Plan finden', piece: 'q', rank: 'Dame', second: true, steps: [
    lesson('linien', 'Türme auf offene Linien', 'Was tun, wenn es keine Taktik gibt?', [
      { fen: 'r4rk1/pp3ppp/2pbbn2/8/8/P1N1B1P1/1PP2PBP/R4RK1 w - - 0 1', text: 'Keine Schachs, nichts zu schlagen? Dann verbessere deine schlechteste Figur. Hier sind das die Türme. Auf der d- und der e-Linie steht kein Bauer mehr: Das sind offene Linien. Stell einen Turm dorthin.', marks: ['d1', 'e1'], move: ['a1d1', 'f1d1', 'f1e1'], good: 'Jetzt schaut der Turm weit ins gegnerische Lager.', wrong: { a1e1: 'Die Linie stimmt. Aber nach Lc4 ist dein anderer Turm eingeklemmt und angegriffen. Nimm den Turm von f1.' } },
      { fen: 'r4rk1/pp3ppp/2p1bn2/8/8/P1N3P1/1PPR1PBP/5RK1 w - - 0 1', text: 'Zwei Türme hintereinander sind noch stärker. Verdopple sie auf der d-Linie.', move: ['f1d1'], good: 'Die d-Linie gehört dir.' },
      { fen: 'r5k1/pp3ppp/8/8/8/6P1/PP3P1P/3R2K1 w - - 0 1', text: 'Und wozu das Ganze? Der Turm will hinein, am liebsten auf die siebte Reihe. Dort stehen die gegnerischen Bauern.', marks: ['b7', 'f7'], move: ['d1d7'], good: 'Der Turm greift b7 an und sperrt den König ein.' },
    ]),
    lesson('vorposten', 'Starke Felder für Springer', 'Ein Springer braucht einen Stützpunkt.', [
      { fen: 'r2q1rk1/pp2bppp/3p4/4p3/4P3/2N5/PPP2PPP/R2Q1RK1 w - - 0 1', text: 'Kein schwarzer Bauer kann das Feld d5 je wieder angreifen. So ein Feld heißt Vorposten. Stell deinen Springer darauf.', marks: ['d5'], move: ['c3d5'], good: 'Hier wird er nie von einem Bauern vertrieben.' },
      { fen: 'r2q1rk1/pp2bppp/3p4/4p3/4P3/3P4/PPPQ1PPP/R3RNK1 w - - 0 1', text: 'Manchmal braucht der Springer zwei Züge. Such das Ziel zuerst, dann den Weg: Er soll nach d5.', marks: ['d5'], move: ['f1e3'], reply: 'a8c8', good: 'Der erste Schritt ist gemacht.' },
      { text: 'Und jetzt ans Ziel.', move: ['e3d5'], good: 'Vom Rand in die Mitte. Das ist ein Plan: Ziel suchen, Weg finden, Schritt für Schritt gehen.' },
      { fen: 'r2q1rk1/pp2bppp/3p4/4p3/2PnP3/3BB3/PP3PPP/R2Q1RK1 w - - 0 1', text: 'Dein Gegner kann das auch. Der schwarze Springer steht auf d4 sehr stark, und kein Bauer von dir kann ihn vertreiben. Tausch ihn ab.', marks: ['d4'], move: ['e3d4'], good: 'Problem gelöst. Starke Figuren des Gegners tauschst du gern.' },
    ]),
    quiz('laeufer', 'Guter oder schlechter Läufer?', 'Stehen deine Bauern auf seiner Feldfarbe, stehen sie ihm im Weg.', [
      { fen: '6k1/pp3p1p/2p3p1/3p4/3P1P2/2P1P3/PP1B2PP/6K1 w - - 0 1', ask: 'Wie gut ist der weiße Läufer?', options: BISHOP, right: 1, why: 'Er zieht auf dunklen Feldern, und fast alle weißen Bauern stehen auch auf dunklen Feldern. Er kommt kaum heraus.' },
      { fen: '6k1/pp3p1p/2p3p1/3p4/3P1P2/2PBP3/PP4PP/6K1 w - - 0 1', ask: 'Gleiche Bauern, anderer Läufer. Wie gut ist er?', options: BISHOP, right: 0, why: 'Er zieht auf hellen Feldern, die meisten eigenen Bauern stehen auf dunklen. Der Weg ist frei.' },
      { fen: '2b3k1/1p4pp/p3p3/3p1p2/3P1P2/2P1PN2/PP4PP/6K1 w - - 0 1', ask: 'Und der schwarze Läufer auf c8?', options: BISHOP, right: 1, why: 'Seine eigenen Bauern auf b7, a6, e6, d5 und f5 stehen alle auf hellen Feldern. Er ist eingesperrt.' },
      { fen: '6k1/1p3p1p/p3p1p1/3pP3/3P4/P2B4/1P3PPP/6K1 w - - 0 1', ask: 'Wie gut ist der weiße Läufer?', options: BISHOP, right: 0, why: 'Die weißen Bauern stehen fast alle auf dunklen Feldern, der Läufer zieht auf hellen. Beide ergänzen sich.' },
    ]),
    lesson('bauern', 'Starke und schwache Bauern', 'Bauern können nicht zurück. Sie bestimmen deinen Plan.', [
      { fen: '8/5pkp/6p1/8/P7/6P1/5PKP/8 w - - 0 1', text: 'Vor deinem a-Bauern steht kein gegnerischer Bauer, und keiner kann ihn schlagen. Das ist ein Freibauer. Freibauern wollen laufen!', marks: ['a8'], move: ['a4a5'], good: 'Der König ist zu weit weg. Der Bauer läuft durch.' },
      { fen: '5k2/5ppp/8/8/3p4/8/4KPPP/8 w - - 0 1', text: 'Gegen einen gegnerischen Freibauern hilft eine Blockade: Stell dich direkt davor.', marks: ['d3'], move: ['e2d3'], good: 'Solange du hier stehst, kommt der Bauer nicht weiter. Hier kannst du ihn danach sogar schlagen.' },
      { fen: '6k1/pp3ppp/8/8/8/2P5/P1P2PPP/6K1 w - - 0 1', text: 'Zwei Bauern auf derselben Linie heißen Doppelbauern. Sie können sich nicht gegenseitig decken und stehen sich im Weg. Schlag deshalb nur so zurück, wenn du dafür etwas bekommst, zum Beispiel eine offene Linie.', marks: ['c2', 'c3'] },
      { fen: '3r2k1/pp3ppp/4b3/3p4/8/2N1P3/PP3PPP/R5K1 w - - 0 1', text: 'Der Bauer d5 hat keine Nachbarn mehr, die ihn decken könnten. Er ist vereinzelt und ein gutes Ziel. Greif ihn ein zweites Mal an.', marks: ['d5'], move: ['a1d1'], good: 'Jetzt sind zwei schwarze Figuren an die Verteidigung gebunden.' },
    ]),
    puzzles('freibauern', 'Freibauern durchbringen', 'Dein Bauer ist fast am Ziel.', 8),
    quiz('plan', 'Welcher Plan ist besser?', 'Ein Zug hat eine gute Idee, der andere nicht.', [
      { fen: '2r3k1/pp3ppp/8/8/8/6P1/PP3P1P/3R2K1 w - - 0 1', ask: 'Was macht dein Turm?', options: two(['Td7', 'd1d7'], ['Ta1', 'd1a1']), right: 0, why: 'Auf d7 greift er b7 an. Auf a1 deckt er nur einen Bauern und überlässt Schwarz die offenen Linien.' },
      { fen: '8/pp3ppp/8/4k3/8/8/PP2KPPP/8 w - - 0 1', ask: 'Im Bauernendspiel: Wohin mit dem König?', options: two(['Kf1', 'e2f1'], ['Ke3', 'e2e3']), right: 1, why: 'Im Endspiel gehört der König in die Mitte. Auf e3 lässt er den schwarzen König nicht vorbei.' },
      { fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 1', ask: 'Du hast rochiert. Was passt besser?', options: two(['g4', 'g2g4'], ['Lg5', 'c1g5']), right: 1, why: 'Lg5 entwickelt die letzte Leichtfigur und fesselt den Springer. g4 reißt den Schutz vor deinem eigenen König auf.' },
      { fen: '6k1/5pp1/7p/8/Pr6/8/5PPP/3R2K1 w - - 0 1', ask: 'Dein Freibauer ist angegriffen. Wie hilfst du ihm?', options: two(['Ta1', 'd1a1'], ['h4', 'h2h4']), right: 0, why: 'Der Turm gehört hinter den Freibauern. Mit jedem Schritt des Bauern bekommt er mehr Platz.' },
    ]),
    lesson('capablanca', 'Rate die Züge von Capablanca', 'Capablanca gegen Tartakower, New York 1924. Du spielst Weiß.', [
      { fen: '5k2/p1p4R/1pr5/3p1pP1/P2P1P2/2P2K2/8/8 w - - 0 35', text: 'Dein Bauer c3 ist angegriffen. Capablanca deckt ihn nicht. Er hat einen Plan: Der König soll über h4 und g5 nach f6 laufen und dem Freibauern helfen. Mach den ersten Schritt.', marks: ['h4', 'g5', 'f6'], move: ['f3g3'], reply: 'c6c3', good: 'Schwarz nimmt den Bauern mit Schach.' },
      { text: 'Weiter nach Plan.', move: ['g3h4'], reply: 'c3f3', good: 'Schwarz greift den nächsten Bauern an.' },
      { text: 'Mach mit dem Freibauern Platz für deinen König.', marks: ['g5'], move: ['g5g6'], reply: 'f3f4', good: 'Noch ein Bauer weg, wieder mit Schach. Macht nichts.' },
      { text: 'Rück mit dem König vor.', move: ['h4g5'], reply: 'f4e4', good: 'Den Bauern f5 lässt du stehen, er schützt deinen König vor Schachs auf der Linie.' },
      { text: 'Der König erreicht sein Ziel. Jetzt droht Matt auf h8.', move: ['g5f6'], reply: 'f8g8', good: 'Ein aktiver König ist mehr wert als zwei Bauern.' },
      { text: 'Gib Schach und hol dir dann die Bauern.', move: ['h7g7'], reply: 'g8h8', good: 'Der schwarze König sitzt in der Ecke.' },
      { text: 'Schlag zu.', move: ['g7c7'], good: 'Capablanca gewann bald darauf. Sein Plan war wichtiger als zwei Bauern.' },
    ], 'Meisterpartie'),
    { id: 'mila-partie', kind: 'Partie', title: 'Gewinne eine ganze Partie gegen Mila', about: 'Die Abschlussprüfung. Hinweise und Zurücknehmen sind erlaubt.', type: 'game', bot: 'mila', goal: 'win' },
  ] },
];

export const LEARN_STEPS = LEARN.flatMap(c => c.steps);
const sets = data.learn.puzzles as Row[][];
export const learnPuzzles = (set: number): Puzzle[] => sets[set].map(read);
/** Stellung und Feld der einzigen Figur, die umsonst zu haben ist. */
export const TAPS = data.learn.taps as [string, string][];

export const isLearned = (i: number, learned: ReadonlySet<string>) => learned.has(LEARN_STEPS[i].id);
/** Der erste offene Schritt, dort steht der Bauer. */
export function currentLearn(learned: ReadonlySet<string>): number {
  const i = LEARN_STEPS.findIndex(s => !learned.has(s.id));
  return i < 0 ? LEARN_STEPS.length : i;
}

/** Stellung am Anfang einer Seite. */
export function pageStart(pages: Page[], i: number): { fen?: string; moves: string[] } {
  const p = pages[i];
  if (p.fen) return { fen: p.fen, moves: [] };
  if (p.line) return { moves: p.line.split(' ') };
  const before = pageStart(pages, i - 1), last = pages[i - 1];
  return { ...before, moves: [...before.moves, ...(last.move ? [last.move[0]] : []), ...(last.reply ? [last.reply] : [])] };
}

const VALUE: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const material = (s: Snapshot, color: 'white' | 'black') => [...s.pos.board].reduce((a, [, p]) => a + (p.color === color ? VALUE[p.role] : 0), 0);

export type GoalState = 'open' | 'done' | 'failed';
/** Ziel einer Partie, allein aus dem Partieverlauf bestimmt. */
export function gameGoal(goal: GameGoal, g: Pick<GameRecord, 'moves' | 'playerColor' | 'result'>): GoalState {
  const white = g.playerColor === 'white', won = g.result === (white ? '1-0' : '0-1'), over: GoalState = g.result ? 'failed' : 'open';
  if (goal === 'win') return won ? 'done' : over;
  if (goal === 'castle') {
    const mine = replay(g.moves).sans.filter((_, i) => (i % 2 === 0) === white), k = mine.findIndex(s => s.startsWith('0-0'));
    return k >= 0 && k < 10 ? 'done' : mine.length >= 10 ? 'failed' : over;
  }
  if (won) return 'done';
  if (goal === 'lead') {
    // Es zählt nur, wenn du wieder am Zug bist. Dann hatte der Gegner Zeit zurückzuschlagen.
    for (let n = white ? 2 : 1; n <= g.moves.length; n += 2) { const s = replay(g.moves.slice(0, n)); if (material(s, g.playerColor) - material(s, other(g.playerColor)) >= 3) return 'done'; }
    return over;
  }
  if (g.moves.length < 30) return over;
  const s = replay(g.moves.slice(0, 30));
  return material(s, g.playerColor) - material(s, other(g.playerColor)) > -3 ? 'done' : 'failed';
}

/** Du spielst beim Ausspielen immer Weiß. */
export function playoutGoal(goal: Playout['goal'], s: Snapshot): GoalState {
  if (s.ending) return s.ending.result === '1-0' ? 'done' : 'failed';
  // Erst wenn Schwarz geantwortet hat, steht fest, dass die neue Dame bleibt
  return goal === 'promote' && s.turn === 'white' && !s.pos.board.pieces('white', 'queen').isEmpty() ? 'done' : 'open';
}
