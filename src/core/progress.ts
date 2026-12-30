import type { GameRecord } from '../shared/types';
import { eloHistory, isCoach, scoreOf } from './bots';
import type { Flaw } from './coach';
import type { Review } from './review';

/** Kürzere Partien sagen nichts aus. */
export const MIN_PLIES = 10;
/** So viele der neuesten Partien fließen in Genauigkeit und Fehler ein. */
export const RECENT = 20;
const SPAN = 5;

export type Practice = { type: 'tactic'; motif: number } | { type: 'mate' } | { type: 'learn'; id: string };
interface Group { title: string; tip: string; kinds: Flaw['kind'][]; practice?: Practice }
export const GROUPS: Group[] = [
  { title: 'Figuren ungedeckt gelassen', kinds: ['hanging'], tip: 'Frag dich vor jedem Zug: Ist danach noch alles gedeckt?', practice: { type: 'learn', id: 'haengend' } },
  { title: 'Zu wenig verteidigt', kinds: ['outnumbered'], tip: 'Zähle auf umkämpften Feldern Angreifer und Verteidiger, bevor du ziehst.' },
  { title: 'Schlecht getauscht', kinds: ['trade'], tip: 'Rechne vor dem Tausch nach, was du bekommst und was du abgibst.' },
  { title: 'Doppelangriffe zugelassen', kinds: ['fork'], tip: 'Achte auf Springer und Dame: Können sie zwei deiner Figuren zugleich angreifen?', practice: { type: 'tactic', motif: 0 } },
  { title: 'Fesselungen übersehen', kinds: ['pin', 'pinnedDefender'], tip: 'Vorsicht, wenn König oder Dame hinter einer anderen Figur auf derselben Linie stehen.', practice: { type: 'tactic', motif: 1 } },
  { title: 'Spieße übersehen', kinds: ['skewer'], tip: 'Stell wertvolle Figuren nicht hintereinander auf eine offene Linie.', practice: { type: 'tactic', motif: 2 } },
  { title: 'Abzüge übersehen', kinds: ['discovered'], tip: 'Achte auf Läufer, Türme und Damen, die nur von einer eigenen Figur verdeckt werden.', practice: { type: 'tactic', motif: 3 } },
  { title: 'Matt nicht kommen sehen', kinds: ['mated'], tip: 'Prüfe bei jedem Zug des Gegners zuerst, welche Schachs er danach hat.', practice: { type: 'mate' } },
  { title: 'Eigenes Matt übersehen', kinds: ['missedMate'], tip: 'Schau dir vor jedem Zug alle Schachs an, die du geben kannst.', practice: { type: 'mate' } },
  { title: 'Materialgewinn ausgelassen', kinds: ['missedMaterial'], tip: 'Such erst nach Schachs und Schlagzügen, bevor du ruhig weiterspielst.', practice: { type: 'tactic', motif: 6 } },
  { title: 'Material in mehreren Zügen verloren', kinds: ['material'], tip: 'Rechne einen Zug weiter: Was droht der Gegner nach deiner Antwort?', practice: { type: 'tactic', motif: 6 } },
];

export interface Progress {
  elo: { game: GameRecord; value: number }[];
  accuracy: { game: GameRecord; value: number }[];
  /** Schnitt der letzten fünf Partien und Unterschied zu den fünf davor */
  mean: number | null; change: number | null;
  wins: number; draws: number; losses: number;
  flaws: { group: Group; count: number }[];
  /** Fehler, die in keine Gruppe passen */
  other: number; judged: number;
}

export const counts = (g: GameRecord) => !!g.result && g.moves.length >= MIN_PLIES;
/** Partien, die ausgewertet werden, die neueste zuerst. `games` ist genauso sortiert. */
export const toJudge = (games: GameRecord[]) => games.filter(counts).slice(0, RECENT);

/** `games` wie aus der Datenbank, die neueste zuerst. */
export function progress(games: GameRecord[], reviews: ReadonlyMap<number, Review>): Progress {
  const old = games.filter(counts).reverse(), rated = old.filter(g => !isCoach(g.opponentId)), values = eloHistory(rated);
  const judged = toJudge(games).reverse().filter(g => reviews.has(g.id!));
  // Mit dem Coach sind Fehler zurückgenommen, das würde die Genauigkeit schönen
  const accuracy = judged.filter(g => !isCoach(g.opponentId)).flatMap(game => { const value = reviews.get(game.id!)!.you.accuracy; return value === null ? [] : [{ game, value }]; });
  const avg = (l: { value: number }[]) => (l.length ? l.reduce((a, b) => a + b.value, 0) / l.length : null);
  const mean = avg(accuracy.slice(-SPAN)), before = accuracy.length >= 2 * SPAN ? avg(accuracy.slice(-2 * SPAN, -SPAN)) : null;
  const mine = judged.flatMap(g => reviews.get(g.id!)!.moments.filter(m => m.mine)), n = (s: number) => rated.filter(g => scoreOf(g) === s).length;
  const flaws = GROUPS.map(group => ({ group, count: mine.filter(m => group.kinds.includes(m.flaw!.kind)).length })).filter(f => f.count).sort((a, b) => b.count - a.count);
  return {
    elo: rated.map((game, i) => ({ game, value: values[i] })), accuracy, mean: mean === null ? null : Math.round(mean), change: mean === null || before === null ? null : Math.round(mean) - Math.round(before),
    wins: n(1), draws: n(0.5), losses: n(0), flaws, other: mine.length - flaws.reduce((a, f) => a + f.count, 0), judged: judged.length,
  };
}
