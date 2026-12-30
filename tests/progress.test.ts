import { describe, expect, it } from 'vitest';
import { eloHistory, estimateElo } from '../src/core/bots';
import { LEARN_STEPS } from '../src/core/learn';
import { GROUPS, progress, RECENT, toJudge } from '../src/core/progress';
import type { Review } from '../src/core/review';
import { MOTIFS } from '../src/core/tactics';
import type { GameRecord } from '../src/shared/types';

let id = 0;
const game = (o: Partial<GameRecord> = {}): GameRecord => ({ id: ++id, startedAt: '2026-12-30T10:00:00Z', finishedAt: null, playerColor: 'white', opponentId: 'nora', clockSeconds: null, incrementSeconds: 0, whiteMs: null, blackMs: null, helps: [], result: '1-0', endReason: 'Matt', moves: Array(20).fill('e2e4'), ...o });
const review = (accuracy: number, kinds: string[] = []) => ({ you: { accuracy }, moments: [...kinds.map(kind => ({ mine: true, flaw: { kind } })), { mine: false, flaw: { kind: 'fork' } }] }) as unknown as Review;

describe('Fortschritt', () => {
  it('Elo-Verlauf endet bei der Schätzung für den Coach', () => {
    const g = [game(), game({ result: '0-1' }), game({ opponentId: 'coach:passend:700' }), game({ playerColor: 'black', result: '0-1' })];
    const h = eloHistory(g); expect(h.at(-1)).toBe(estimateElo(g)); expect(h[0]).toBe(780); expect(h[1]).toBeLessThan(h[0]); expect(h[2]).toBe(h[1]); expect(h[3]).toBeGreaterThan(h[2]);
  });
  it('zählt nur beendete, lange Partien und lässt den Coach bei Elo und Genauigkeit weg', () => {
    const games = [game({ result: '1/2-1/2' }), game({ opponentId: 'coach:leicht:400' }), game({ moves: ['e2e4'] }), game({ result: null }), game({ result: '0-1' })];
    const p = progress(games, new Map([[games[0].id!, review(80, ['hanging'])], [games[1].id!, review(99, ['hanging', 'pin', 'pinnedDefender', 'worse'])], [games[4].id!, review(60, ['hanging'])]]));
    expect([p.wins, p.draws, p.losses]).toEqual([0, 1, 1]); expect(p.elo.map(e => e.game.id)).toEqual([games[4].id, games[0].id]);
    expect(p.accuracy.map(a => a.value)).toEqual([60, 80]); expect(p.mean).toBe(70); expect(p.change).toBeNull(); expect(p.judged).toBe(3);
    expect(p.flaws.map(f => [f.group.title, f.count])).toEqual([['Figuren ungedeckt gelassen', 3], ['Fesselungen übersehen', 2]]); expect(p.other).toBe(1);
  });
  it('vergleicht fünf mit fünf und nimmt höchstens 20 Partien', () => {
    const games = Array.from({ length: 25 }, () => game()), p = progress(games, new Map(games.map((g, i) => [g.id!, review(i < 5 ? 80 : 70)])));
    expect(toJudge(games).length).toBe(RECENT); expect(p.accuracy.length).toBe(RECENT); expect([p.mean, p.change]).toEqual([80, 10]);
    expect(progress([], new Map())).toMatchObject({ elo: [], mean: null, flaws: [], judged: 0 });
  });
  it('jede Übung gibt es wirklich', () => {
    for (const { practice: p } of GROUPS) { if (p?.type === 'learn') expect(LEARN_STEPS.some(s => s.id === p.id)).toBe(true); if (p?.type === 'tactic') expect(p.motif).toBeLessThanOrEqual(MOTIFS.length); }
    expect([MOTIFS[0].theme, MOTIFS[1].theme, MOTIFS[2].theme]).toEqual(['fork', 'pin', 'skewer']);
  });
});
