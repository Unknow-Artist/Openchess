import { botById } from '../core/bots';
import { findMistakes, type Mistake } from '../core/mistakes';
import { endedEval } from '../core/review';
import { replay } from '../core/rules';
import type { Analysis, GameRecord } from '../shared/types';
import { gamesSaved } from './game';

/** Ergänzt fehlende Bewertungen einer Partie. `false` heißt abgebrochen. */
export async function evaluate(g: GameRecord, evals: Record<number, Analysis>, live: () => boolean): Promise<boolean> {
  for (let i = 0; i <= g.moves.length; i++) {
    if (!live()) return false;
    if (evals[i]) continue;
    const ending = i === g.moves.length ? replay(g.moves).ending : null;
    evals[i] = ending ? endedEval(ending) : await window.api.analyse(g.moves.slice(0, i), false);
    await window.api.saveEval(g.id!, i, evals[i]);
  }
  return live();
}

/** Geht neue Partien im Hintergrund durch. Jede Bewertung wird gespeichert, ein Abbruch kostet also nichts. */
export async function mineGames(live: () => boolean, found: (g: GameRecord, list: Mistake[]) => Promise<void>) {
  await gamesSaved();
  for (const g of await window.api.unminedGames()) {
    const evals = await window.api.getEvals(g.id!);
    if (!(await evaluate(g, evals, live))) return;
    const list = await findMistakes(g, evals, botById(g.opponentId).name, m => window.api.analyse(m, false, true), live);
    if (!list) return;
    await found(g, list);
  }
}
