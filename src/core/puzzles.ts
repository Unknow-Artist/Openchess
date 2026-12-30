import data from '../shared/puzzles.json';
import type { PieceKey } from './bots';
import { replay, standardUci, type Snapshot } from './rules';

export interface Puzzle { id: string; /** Stellung vor dem letzten Zug des Gegners */ fen: string; moves: string[]; rating: number; themes: string[] }
export type Row = [string, string, string, number, string];
export const read = ([id, fen, moves, rating, themes]: Row): Puzzle => ({ id, fen, moves: moves.split(' '), rating, themes: themes.split(' ') });
const tactics = data.tactics as Row[], trail = data.trail as Row[], daily = data.daily as Row[][];

let index: Map<string, Row> | null = null;
/** Findet ein Rätsel aus allen Bereichen der App. */
export function puzzleById(id: string): Puzzle | null {
  index ??= new Map([...trail, ...daily.flat(), ...tactics, ...(data.learn.puzzles as Row[][]).flat()].map(r => [r[0], r]));
  const r = index.get(id);
  return r ? read(r) : null;
}

export const PER_STEP = 5;
export const CHAPTERS: { title: string; piece: PieceKey; rank: string }[] = [
  { title: 'Matt in einem Zug', piece: 'n', rank: 'Springer' }, { title: 'Gabel und Fesselung', piece: 'b', rank: 'Läufer' },
  { title: 'Spieß und Abzug', piece: 'r', rank: 'Turm' }, { title: 'Matt in zwei Zügen', piece: 'q', rank: 'Dame' },
];
export const LEVELS = ['Zum Aufwärmen', 'Leicht', 'Leicht', 'Mittel', 'Mittel', 'Knifflig', 'Knifflig', 'Prüfung vor der Umwandlung'];
export const STEPS = CHAPTERS.length * 8;
export const stepPuzzles = (step: number): Puzzle[] => trail.slice(step * PER_STEP, (step + 1) * PER_STEP).map(read);
export const stepCount = (step: number, solved: ReadonlySet<string>) => trail.slice(step * PER_STEP, (step + 1) * PER_STEP).filter(r => solved.has(r[0])).length;
/** Das erste Feld, das noch nicht geschafft ist. Dort steht der Bauer. */
export function currentStep(solved: ReadonlySet<string>): number {
  for (let i = 0; i < STEPS; i++) if (stepCount(i, solved) < PER_STEP) return i;
  return STEPS;
}

export const DAILY_LEVELS = ['Leicht', 'Mittel', 'Schwer'];
const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
export const dailyPuzzles = (d: Date): Puzzle[] => daily.map(level => read(level[dayNumber(d) % level.length]));

export const TACTIC_LEVELS = ['Leicht', 'Mittel', 'Schwer'], PER_LEVEL = 10;
const levelRows = (motif: number, level: number) => tactics.slice((motif * 3 + level) * PER_LEVEL, (motif * 3 + level + 1) * PER_LEVEL);
export const tacticPuzzles = (motif: number, level: number): Puzzle[] => levelRows(motif, level).map(read);
export const tacticCount = (motif: number, level: number, solved: ReadonlySet<string>) => levelRows(motif, level).filter(r => solved.has(r[0])).length;
export const tacticTotal = (solved: ReadonlySet<string>) => [tactics.filter(r => solved.has(r[0])).length, tactics.length] as const;

/** Das Ziel, ohne das Motiv zu verraten. */
export function goal(p: Puzzle): string {
  const n = p.themes.find(t => /^mateIn\d$/.test(t))?.at(-1);
  if (n) return n === '1' ? 'Setze in einem Zug matt' : `Setze in ${n} Zügen matt`;
  return p.themes.includes('crushing') ? 'Finde den Gewinnzug' : 'Hol dir einen klaren Vorteil';
}

const IDEA: [string, string][] = [
  ['smotheredMate', 'Ersticktes Matt: Die eigenen Figuren nehmen dem König alle Felder.'], ['backRankMate', 'Grundreihenmatt: Die eigenen Bauern sperren den König ein.'],
  ['fork', 'Gabel: Eine Figur greift zwei Ziele gleichzeitig an.'], ['skewer', 'Spieß: Die wertvollere Figur muss weichen, dahinter steht die Beute.'],
  ['discoveredAttack', 'Abzug: Eine Figur macht Platz, und die dahinter greift an.'], ['pin', 'Fesselung: Eine Figur darf nicht wegziehen, weil dahinter etwas Wertvolleres steht.'],
  ['trappedPiece', 'Gefangene Figur: Sie hat kein sicheres Feld mehr.'], ['deflection', 'Ablenkung: Ein Verteidiger wird von seiner Aufgabe weggelockt.'],
  ['attraction', 'Hinlenkung: Eine Figur wird auf ein schlechtes Feld gezogen.'], ['capturingDefender', 'Verteidiger beseitigt: Danach ist die Beute ungeschützt.'],
  ['intermezzo', 'Zwischenzug: Erst eine stärkere Drohung, dann zurückschlagen.'], ['quietMove', 'Stiller Zug: Kein Schach, kein Schlagen und trotzdem nicht abzuwehren.'],
  ['sacrifice', 'Opfer: Du gibst Material und bekommst mehr zurück.'], ['hangingPiece', 'Ungedeckte Figur: Sie ließ sich einfach schlagen.'],
];
/** `first` ist das gerade geübte Motiv und hat Vorrang. */
export const idea = (p: Puzzle, first?: string) => (IDEA.find(([t]) => t === first && p.themes.includes(t)) ?? IDEA.find(([t]) => p.themes.includes(t)))?.[1] ?? null;

/** `n` zählt gespielte Züge, der erste gehört dem Gegner. */
export const puzzleAt = (p: Puzzle, n: number): Snapshot => replay(p.moves.slice(0, n), p.fen);
/** Richtig ist der Lösungszug oder jedes andere Matt. */
export function isSolution(p: Puzzle, n: number, uci: string): boolean {
  const snap = puzzleAt(p, n), move = standardUci(snap.pos, uci);
  if (move === standardUci(snap.pos, p.moves[n])) return true;
  return replay([...p.moves.slice(0, n), move], p.fen).ending?.reason === 'Matt';
}
