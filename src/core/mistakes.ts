import type { Analysis, Color, GameRecord } from '../shared/types';
import { describeFlaw, diagnose, isBlunder, needsSecondLook, sanOf } from './coach';
import { endedEval, lineSans } from './review';
import { replay } from './rules';
import { winChance } from './uci';

/** Ein großer Fehler aus einer eigenen Partie, vollständig genug, um ihn ohne die Partie zu üben. */
export interface Mistake {
  /** Aus der Stellung gebildet: Derselbe Fehler in zwei Partien wird nur einmal geübt. */
  id: string;
  startedAt: string; opponentId: string; color: Color;
  prior: string[]; played: string; san: string; text: string;
  /** Bewertung vor dem Fehler, aus Sicht von Weiß */
  cp: number; best: string; bestSan: string; line: string[];
}
export const isOwn = (id: string) => id.startsWith('p:');
export const PER_GAME = 3;
/** So viele Verdachtsfälle rechnet Openchess je Partie höchstens nach. */
const CHECKS = 6;

/** Halbzüge, die nach einem großen Fehler aussehen, der schlimmste zuerst. */
export function suspects(g: GameRecord, evals: Record<number, Analysis>): number[] {
  const out: [ply: number, loss: number][] = [];
  for (let ply = g.playerColor === 'white' ? 1 : 2; ply <= g.moves.length; ply += 2) {
    const before = evals[ply - 1], after = evals[ply], white = g.playerColor === 'white', sign = white ? 1 : -1;
    if (!before || !after || !needsSecondLook(g.moves[ply - 1], before, after, white, null)) continue;
    out.push([ply, winChance(before.cp * sign) - winChance(after.cp * sign)]);
  }
  return out.sort((a, b) => b[1] - a[1]).slice(0, CHECKS).map(([ply]) => ply);
}

/** Bestätigt Verdachtsfälle mit `deep`, einer längeren Rechnung. `null` heißt abgebrochen. */
export async function findMistakes(g: GameRecord, evals: Record<number, Analysis>, bot: string, deep: (moves: string[]) => Promise<Analysis>, live = () => true): Promise<Mistake[] | null> {
  const out: Mistake[] = [], white = g.playerColor === 'white';
  for (const ply of suspects(g, evals)) {
    if (out.length === PER_GAME) break;
    const prior = g.moves.slice(0, ply - 1), played = g.moves[ply - 1], start = replay(prior), next = replay([...prior, played]);
    if (!live()) return null;
    const before = await deep(prior);
    if (!live()) return null;
    const after = next.ending ? endedEval(next.ending) : await deep([...prior, played]);
    if (!before.best || before.best === played || !isBlunder(played, before, after, white, null)) continue;
    out.push({
      id: `p:${start.fen.split(' ').slice(0, 4).join(' ')}`, startedAt: g.startedAt, opponentId: g.opponentId, color: g.playerColor,
      prior, played, san: sanOf(start.pos, played), text: describeFlaw(diagnose(start.pos, played, after, before), true, bot),
      cp: before.cp, best: before.best, bestSan: sanOf(start.pos, before.best), line: lineSans(start.pos, before.pv),
    });
  }
  return live() ? out : null;
}
