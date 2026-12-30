import type { Line } from './uci';
import { MATE_CP } from './uci';

export type PieceKey = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';
export interface MoveInfo { role: string; capture: boolean; check: boolean }

export interface Bot {
  id: string; name: string; piece: PieceKey; elo: number | null; tag: string; about: string; hello: string;
  /** Eigene Abschwächung unterhalb von 1320 Elo. */
  weak?: { depth: number; lines: number; temp: number; likes: (m: MoveInfo) => boolean };
  /** Drosselung durch Stockfish selbst. */
  uciElo?: number;
  movetime: number;
}

export const BOTS: Bot[] = [
  { id: 'emil', name: 'Emil', piece: 'p', elo: 400, tag: 'Lernt gerade die Regeln', about: 'Lässt oft Figuren stehen. Gut, um Mattsetzen zu üben.', hello: 'Ich weiß fast schon, wie der Springer zieht!',
    movetime: 300, weak: { depth: 2, lines: 60, temp: 230, likes: () => false } },
  { id: 'nora', name: 'Nora', piece: 'p', elo: 700, tag: 'Greift gern früh an', about: 'Bringt die Dame schnell ins Spiel und vergisst dabei die Verteidigung.', hello: 'Achtung, meine Dame kommt gleich raus.',
    movetime: 300, weak: { depth: 3, lines: 40, temp: 110, likes: m => m.check || m.role === 'queen' } },
  { id: 'jonas', name: 'Jonas', piece: 'n', elo: 1000, tag: 'Liebt Springergabeln', about: 'Übersieht selten einfache Drohungen, plant aber nicht weit.', hello: 'Pass auf deine Dame auf. Meine Springer sind hungrig.',
    movetime: 400, weak: { depth: 5, lines: 20, temp: 60, likes: m => m.role === 'knight' } },
  { id: 'mila', name: 'Mila', piece: 'b', elo: 1300, tag: 'Spielt ruhig und solide', about: 'Tauscht gern ab. Du brauchst Geduld und ein gutes Endspiel.', hello: 'Schön ruhig bleiben. Wir haben Zeit.',
    movetime: 500, weak: { depth: 7, lines: 10, temp: 32, likes: m => m.capture } },
  { id: 'viktor', name: 'Viktor', piece: 'r', elo: 1600, tag: 'Starker Vereinsspieler', about: 'Bestraft ungedeckte Figuren sofort.', hello: 'Guten Tag. Möge der Bessere gewinnen.', movetime: 600, uciElo: 1600 },
  { id: 'selma', name: 'Selma', piece: 'q', elo: 2000, tag: 'Sehr stark, kaum Fehler', about: 'Hier brauchst du einen Plan und saubere Taktik.', hello: 'Ich bin gespannt auf deinen Plan.', movetime: 800, uciElo: 2000 },
  { id: 'stockfish', name: 'Stockfish', piece: 'k', elo: null, tag: 'Volle Stärke, ungebremst', about: 'Stärker als jeder Mensch. Zum Staunen und Ausprobieren.', hello: 'Berechne. Bitte nicht erschrecken.', movetime: 1000 },
];

export type Strength = 'leicht' | 'passend' | 'fordernd';
export const STRENGTHS: Record<Strength, { label: string; offset: number }> = {
  leicht: { label: 'Leicht', offset: -300 }, passend: { label: 'Passend zu mir', offset: 0 }, fordernd: { label: 'Fordernd', offset: 300 },
};
export const isCoach = (id: string) => id.startsWith('coach:');
/** Stärke und Elo stecken in der Kennung, damit eine fortgesetzte Partie gleich stark bleibt. */
export const coachId = (s: Strength, playerElo: number) => `coach:${s}:${Math.max(400, Math.min(2200, Math.round((playerElo + STRENGTHS[s].offset) / 50) * 50))}`;

function coachBot(id: string): Bot {
  const elo = Number(id.split(':')[2]) || 700;
  const bot: Bot = { id, name: 'Coach', piece: 'p', elo, tag: 'Hilft dir bei jedem Zug', about: '', hello: '', movetime: 500 };
  if (elo >= 1320) return { ...bot, uciElo: elo };
  // Zwischen den vier schwachen Bots mitteln
  const steps = BOTS.filter(b => b.weak), hi = steps.find(b => b.elo! >= elo) ?? steps.at(-1)!, lo = [...steps].reverse().find(b => b.elo! <= elo) ?? steps[0];
  const t = hi === lo ? 0 : (elo - lo.elo!) / (hi.elo! - lo.elo!), near = (t < 0.5 ? lo : hi).weak!;
  return { ...bot, weak: { depth: near.depth, lines: near.lines, temp: lo.weak!.temp + t * (hi.weak!.temp - lo.weak!.temp), likes: () => false } };
}
export const botById = (id: string): Bot => (isCoach(id) ? coachBot(id) : BOTS.find(b => b.id === id) ?? BOTS[1]);

type Rated = { opponentId: string; playerColor: string; result: string | null; moves: string[] };
export const scoreOf = (g: Pick<Rated, 'playerColor' | 'result'>) => (g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.playerColor === 'white') ? 1 : 0);
const shown = (elo: number) => Math.round(Math.max(400, Math.min(2200, elo)));

/** Deine geschätzte Stärke nach jeder Partie, älteste zuerst. */
export function eloHistory(games: Rated[]): number[] {
  let elo = 700;
  return games.map(g => {
    // Coach-Partien haben Hilfe, sehr kurze Partien sagen nichts aus
    if (g.result && !isCoach(g.opponentId) && g.moves.length >= 10) elo += 160 * (scoreOf(g) - 1 / (1 + 10 ** (((botById(g.opponentId).elo ?? 3200) - elo) / 400)));
    return shown(elo);
  });
}
/** Schätzt deine Stärke aus beendeten Partien gegen Bots, älteste zuerst. Ohne Partien gilt 700. */
export const estimateElo = (games: Rated[]): number => eloHistory(games).at(-1) ?? 700;

const STYLE_BONUS = 30;

/** Wählt einen Zug: je größer der Verlust, desto unwahrscheinlicher. */
export function chooseMove(lines: Line[], bot: Bot, info: (uci: string) => MoveInfo, random = Math.random): string | null {
  const all = lines.filter(l => l.pv[0]);
  if (!bot.weak || all.length < 2) return all[0]?.pv[0] ?? null;
  // Kein Bot lässt absichtlich ein Matt in einem Zug zu
  const safe = all.filter(l => l.mate === null || l.mate > 0 || l.mate < -1);
  const pool = safe.length ? safe : all;
  const clamp = (cp: number) => Math.max(-1500, Math.min(1500, Math.abs(cp) > MATE_CP - 1000 ? Math.sign(cp) * 1500 : cp));
  const best = Math.max(...pool.map(l => clamp(l.cp)));
  const { temp, likes } = bot.weak;
  const weights = pool.map(l => Math.exp(-Math.max(0, best - clamp(l.cp) - (likes(info(l.pv[0])) ? STYLE_BONUS : 0)) / temp));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) if ((r -= weights[i]) <= 0) return pool[i].pv[0];
  return pool[0].pv[0];
}

/** Rechenzeit: nie mehr als ein Vierzigstel der Restzeit. */
export const thinkTime = (bot: Bot, remainingMs: number | null) =>
  Math.round(remainingMs === null ? bot.movetime : Math.max(30, Math.min(bot.movetime, remainingMs / 40)));
