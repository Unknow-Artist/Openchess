import { Chess } from 'chessops/chess';
import { parseUci } from 'chessops/util';
import type { Analysis, Color } from '../shared/types';
import { describeFlaw, diagnose, sanOf, type Flaw } from './coach';
import type { Ending } from './rules';
import { judge, winChance, type Verdict } from './uci';

export const endedEval = (e: Ending): Analysis => ({ cp: e.result === '1-0' ? 10000 : e.result === '0-1' ? -10000 : 0, mate: null, best: null, threat: null, pv: [], threatPv: [] });

export interface ReviewedMove {
  ply: number; mine: boolean; san: string; verdict: Verdict;
  /** Nur bei Fehlern und Patzern */
  flaw: Flaw | null; text: string;
  better: string | null; betterSan: string; betterLine: string[];
}
export interface Side { accuracy: number | null; ungenau: number; fehler: number; patzer: number }
export interface Review { moves: ReviewedMove[]; you: Side; bot: Side; moments: ReviewedMove[]; pattern: string | null }

const PATTERN: Partial<Record<Flaw['kind'], string>> = {
  hanging: 'Figuren ungedeckt gelassen', trade: 'ungünstige Tausche zugelassen', outnumbered: 'zu wenig verteidigt', fork: 'Doppelangriffe zugelassen', skewer: 'Spieße zugelassen', discovered: 'Abzüge zugelassen', pin: 'Fesselungen zugelassen', pinnedDefender: 'einer gefesselten Figur die Deckung überlassen',
  mated: 'Mattangriffe übersehen', missedMate: 'ein Matt ausgelassen', missedMaterial: 'Materialgewinn ausgelassen', material: 'Material in mehreren Zügen verloren',
};

/** Spielt eine Variante nach und schreibt sie in deutscher Notation. */
export function lineSans(start: Chess, pv: string[], max = 5): string[] {
  const pos = start.clone(), out: string[] = [];
  for (const uci of pv.slice(0, max)) {
    const m = parseUci(uci);
    if (!m || !pos.isLegal(m)) break;
    out.push(sanOf(pos, uci));
    pos.play(m);
  }
  return out;
}

/** Wertet alle Züge aus, für die beide Bewertungen schon da sind. */
export function reviewGame(moves: string[], evals: Record<number, Analysis>, player: Color, bot: string): Review {
  const pos = Chess.default(), out: ReviewedMove[] = [], losses: [number[], number[]] = [[], []];
  for (let i = 0; i < moves.length; i++) {
    const before = evals[i], after = evals[i + 1], uci = moves[i];
    if (!before || !after) break;
    const white = pos.turn === 'white', mine = pos.turn === player, best = before.best === uci, sign = white ? 1 : -1;
    const verdict: Verdict = best ? 'gut' : judge(before.cp, after.cp, white);
    losses[mine ? 0 : 1].push(best ? 0 : Math.max(0, winChance(before.cp * sign) - winChance(after.cp * sign)));
    const flaw = verdict === 'fehler' || verdict === 'patzer' ? diagnose(pos, uci, after, before) : null;
    out.push({
      ply: i + 1, mine, san: sanOf(pos, uci), verdict, flaw, text: flaw ? describeFlaw(flaw, mine, bot) : '',
      better: verdict === 'gut' ? null : before.best, betterSan: before.best ? sanOf(pos, before.best) : '', betterLine: verdict === 'gut' ? [] : lineSans(pos, before.pv),
    });
    pos.play(parseUci(uci)!);
  }
  const side = (mine: boolean): Side => {
    const l = losses[mine ? 0 : 1], n = (v: Verdict) => out.filter(m => m.mine === mine && m.verdict === v).length;
    // Formel von Lichess: kleine Verluste kosten wenig, große viel
    const acc = l.map(x => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * x) - 3.1669)));
    return { accuracy: acc.length ? Math.round(acc.reduce((a, b) => a + b, 0) / acc.length) : null, ungenau: n('ungenau'), fehler: n('fehler'), patzer: n('patzer') };
  };
  const moments = out.filter(m => m.flaw), count = new Map<string, number>();
  for (const m of moments) { const p = m.mine && PATTERN[m.flaw!.kind]; if (p) count.set(p, (count.get(p) ?? 0) + 1); }
  const top = [...count].sort((a, b) => b[1] - a[1])[0];
  return { moves: out, you: side(true), bot: side(false), moments, pattern: top && top[1] >= 2 ? `Achte beim nächsten Mal darauf: Du hast ${top[1]} Mal ${top[0]}.` : null };
}
