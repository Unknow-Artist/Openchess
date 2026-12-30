import type { Mistake } from '../core/mistakes';
import type { ReviewCard } from '../core/reviews';
export type Color = 'white' | 'black';
export type HelpKey = 'chat' | 'eval' | 'threat' | 'best' | 'feedback' | 'hints' | 'undo';
export type Result = '1-0' | '0-1' | '1/2-1/2';

export interface GameRecord {
  id: number | null;
  startedAt: string;
  finishedAt: string | null;
  playerColor: Color;
  opponentId: string;
  /** Minuten*60, null = ohne Uhr */
  clockSeconds: number | null;
  incrementSeconds: number;
  whiteMs: number | null;
  blackMs: number | null;
  helps: HelpKey[];
  result: Result | null;
  endReason: string | null;
  moves: string[];
}

/** Bewertung immer aus Sicht von Weiß. */
export interface Analysis {
  cp: number;
  mate: number | null;
  best: string | null;
  threat: string | null;
  /** Beste Variante ab dieser Stellung */
  pv: string[];
  threatPv: string[];
}

export interface Api {
  botMove(botId: string, moves: string[], remainingMs: number | null, startFen?: string): Promise<string | null>;
  cancelBot(): Promise<void>;
  /** `deep` rechnet deutlich länger, für die Warnungen des Coachs. */
  analyse(moves: string[], withThreat: boolean, deep?: boolean): Promise<Analysis>;
  saveGame(game: GameRecord): Promise<number>;
  listGames(): Promise<GameRecord[]>;
  /** Gespeicherte Bewertungen, Index = Anzahl gespielter Züge */
  getEvals(gameId: number): Promise<Record<number, Analysis>>;
  saveEval(gameId: number, ply: number, a: Analysis): Promise<void>;
  solvedPuzzles(): Promise<string[]>;
  solvePuzzle(id: string, clean: boolean): Promise<void>;
  /** Beendete Partien, die noch nicht nach großen Fehlern durchsucht sind */
  unminedGames(): Promise<GameRecord[]>;
  mistakes(): Promise<Mistake[]>;
  saveMistakes(gameId: number, list: [Mistake, ReviewCard][]): Promise<void>;
  /** Rätsel, die wiederkommen, mit ihrem nächsten Termin */
  reviews(): Promise<[string, ReviewCard][]>;
  /** `null` heißt: Das Rätsel sitzt und kommt nicht mehr. */
  setReview(id: string, card: ReviewCard | null): Promise<void>;
  /** Geschaffte Schritte des Lernwegs */
  learnedSteps(): Promise<string[]>;
  learnStep(id: string): Promise<void>;
  getSettings(): Promise<Record<string, unknown>>;
  setSetting(key: string, value: unknown): Promise<void>;
}
