import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { isNormal } from 'chessops/types';
import { botById, chooseMove, thinkTime, type MoveInfo } from '../core/bots';
import { replay } from '../core/rules';
import type { Analysis } from '../shared/types';
import type { Engine } from './engine';

export async function botMove(engine: Engine, botId: string, moves: string[], remainingMs: number | null, startFen?: string): Promise<string | null> {
  const bot = botById(botId), { pos } = replay(moves, startFen);
  const position = `${startFen ? `fen ${startFen}` : 'startpos'}${moves.length ? ' moves ' + moves.join(' ') : ''}`;
  const time = thinkTime(bot, remainingMs);
  if (!bot.weak) {
    const { best } = await engine.search({ position, go: `movetime ${time}`, options: { MultiPV: 1, UCI_LimitStrength: !!bot.uciElo, ...(bot.uciElo ? { UCI_Elo: bot.uciElo } : {}) } });
    return best;
  }
  const info = (uci: string): MoveInfo => {
    const m = parseUci(uci)!, san = makeSan(pos, m);
    return { role: isNormal(m) ? pos.board.get(m.from)!.role : '', capture: san.includes('x'), check: /[+#]/.test(san) };
  };
  const { lines, best } = await engine.search({ position, go: `depth ${bot.weak.depth} movetime ${time}`, options: { MultiPV: bot.weak.lines, UCI_LimitStrength: false } });
  return chooseMove(lines, bot, info) ?? best;
}

/** Rechenzeit je Stellung, wenn der Coach vor einer Warnung nachrechnet. */
export const DEEP_MS = 1200;

export async function analyse(engine: Engine, moves: string[], withThreat: boolean, movetime = 300): Promise<Analysis> {
  const { fen, turn, check, ending } = replay(moves);
  const { best, lines } = await engine.search({ position: `startpos${moves.length ? ' moves ' + moves.join(' ') : ''}`, go: `movetime ${movetime}` });
  const sign = turn === 'white' ? 1 : -1, top = lines[0];
  let threat: string | null = null, threatPv: string[] = [];
  // Drohung: Was würde der Gegner spielen, wenn er noch einmal dran wäre?
  if (withThreat && !check && !ending) {
    const f = fen.split(' ');
    f[1] = turn === 'white' ? 'b' : 'w'; f[3] = '-';
    const t = await engine.search({ position: `fen ${f.join(' ')}`, go: `movetime ${Math.round(movetime / 2)}` });
    const quiet = -(top?.cp ?? 0);
    // Nur zeigen, wenn der Zug wirklich etwas einbringt
    if (t.lines[0] && t.lines[0].cp - quiet >= 150) { threat = t.best; threatPv = t.lines[0].pv; }
  }
  return { cp: (top?.cp ?? 0) * sign, mate: top?.mate == null ? null : top.mate * sign, best, threat, pv: top?.pv ?? [], threatPv };
}
