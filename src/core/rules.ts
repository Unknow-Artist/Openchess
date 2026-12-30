import { Chess } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { makeUci, parseSquare, parseUci } from 'chessops/util';
import type { Color, Result } from '../shared/types';

export const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
const GERMAN: Record<string, string> = { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' };
export const germanSan = (san: string) => san.replace(/[KQRBN]/g, c => GERMAN[c]).replaceAll('O', '0');

export interface Ending { result: Result; reason: string }
export interface Snapshot {
  pos: Chess;
  fen: string;
  sans: string[];
  turn: Color;
  check: boolean;
  dests: Map<string, string[]>;
  lastMove: [string, string] | null;
  ending: Ending | null;
}

/** Chessops kennt Rochade auch als „König schlägt Turm“. Stockfish erwartet e1g1. */
export function standardUci(pos: Chess, uci: string): string {
  const m = parseUci(uci);
  if (!m || !isNormal(m)) return uci;
  const from = pos.board.get(m.from), to = pos.board.get(m.to);
  if (from?.role === 'king' && to?.role === 'rook' && from.color === to.color)
    return makeUci({ from: m.from, to: m.to > m.from ? m.from + 2 : m.from - 2 });
  return uci;
}

export function isPromotion(pos: Chess, from: string, to: string): boolean {
  const piece = pos.board.get(parseSquare(from)!);
  return piece?.role === 'pawn' && (to[1] === '8' || to[1] === '1');
}

export function isLegal(pos: Chess, uci: string): boolean {
  const m = parseUci(uci);
  if (!m || !isNormal(m)) return false;
  const promo = isPromotion(pos, uci.slice(0, 2), uci.slice(2, 4));
  if (promo !== !!m.promotion) return false;
  return !!chessgroundDests(pos).get(uci.slice(0, 2) as never)?.includes(uci.slice(2, 4) as never);
}

function endingOf(pos: Chess, repeats: number): Ending | null {
  if (pos.isCheckmate()) return { result: pos.turn === 'white' ? '0-1' : '1-0', reason: 'Matt' };
  const draw = pos.isStalemate() ? 'Patt'
    : pos.isInsufficientMaterial() ? 'zu wenig Material'
    : repeats >= 3 ? 'dreifache Wiederholung'
    : pos.halfmoves >= 100 ? '50-Züge-Regel' : null;
  return draw ? { result: '1/2-1/2', reason: draw } : null;
}

/** Spielt die Züge ab der Grundstellung oder der angegebenen Stellung nach. Wirft bei einem ungültigen Zug. */
export function replay(moves: readonly string[], startFen?: string): Snapshot {
  const pos = startFen ? Chess.fromSetup(parseFen(startFen).unwrap()).unwrap() : Chess.default(), sans: string[] = [], seen = new Map<string, number>();
  // Für Wiederholungen zählen Stellung, Zugrecht, Rochade und en passant
  const key = () => makeFen(pos.toSetup()).split(' ').slice(0, 4).join(' ');
  const visit = () => { const k = key(), n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return n; };
  let repeats = visit();
  for (const uci of moves) {
    if (!isLegal(pos, uci)) throw new Error(`Ungültiger Zug: ${uci}`);
    const m = parseUci(uci)!;
    sans.push(germanSan(makeSan(pos, m)));
    pos.play(m);
    repeats = visit();
  }
  const last = moves.at(-1);
  return {
    pos, sans, turn: pos.turn, fen: makeFen(pos.toSetup()), check: pos.isCheck(),
    dests: chessgroundDests(pos) as Map<string, string[]>,
    lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : null,
    ending: endingOf(pos, repeats),
  };
}

/** Zeit abgelaufen: Remis, wenn der Gegner gar nicht mattsetzen kann. */
export function timeoutEnding(pos: Chess, loser: Color): Ending {
  if (pos.hasInsufficientMaterial(other(loser))) return { result: '1/2-1/2', reason: 'Zeit abgelaufen, zu wenig Material' };
  return { result: loser === 'white' ? '0-1' : '1-0', reason: 'Zeit' };
}
