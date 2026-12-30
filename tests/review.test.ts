import { afterAll, describe, expect, it } from 'vitest';
import { describeFlaw } from '../src/core/coach';
import { endedEval, reviewGame } from '../src/core/review';
import { replay } from '../src/core/rules';
import { Store } from '../src/main/db';
import { Engine } from '../src/main/engine';
import { analyse } from '../src/main/play';
import type { Analysis } from '../src/shared/types';

const g = (s: string) => s.split(' ');
const an = (cp: number, pv = ''): Analysis => ({ cp, mate: null, best: pv.split(' ')[0] || null, threat: null, pv: pv ? g(pv) : [], threatPv: [] });

describe('Auswertung', () => {
  const moves = g('e2e4 e7e5 d1h5 b8c6 h5h7 h8h7');
  const evals = { 0: an(20, 'e2e4'), 1: an(20, 'e7e5'), 2: an(20, 'g1f3'), 3: an(-10, 'b8c6'), 4: an(-10, 'f1c4 g7g6'), 5: an(-900, 'h8h7'), 6: an(-900, 'b1c3') };
  it('findet den Patzer aus deiner und fremder Sicht', () => {
    const r = reviewGame(moves, evals, 'white', 'Nora');
    expect(r.moments.map(m => m.ply)).toEqual([5]);
    expect(r.moments[0].text).toBe('Deine Dame auf h7 ist nicht gedeckt. Nora kann sie mit Txh7 einfach schlagen.');
    expect(r.moments[0].betterLine).toEqual(['Lc4', 'g6']);
    expect(r.you.patzer).toBe(1); expect(r.bot.accuracy).toBe(100); expect(r.you.accuracy!).toBeLessThan(80);
    expect(reviewGame(moves, evals, 'black', 'Coach').moments[0].text).toBe('Die Dame vom Coach auf h7 ist nicht gedeckt. Du kannst sie mit Txh7 einfach schlagen.');
  });
  it('wertet nur aus, was schon berechnet ist', () => {
    const { 3: _, ...part } = evals;
    expect(reviewGame(moves, part, 'white', 'Nora').moves.length).toBe(2);
    expect(reviewGame(moves, {}, 'white', 'Nora').you.accuracy).toBeNull();
  });
  it('schreibt für beide Seiten richtige Sätze', () => {
    const trade = { kind: 'trade', role: 'queen', taker: 'rook', sq: 'd5', answer: 'Txd5' } as const;
    expect(describeFlaw(trade, true, 'Nora')).toBe('Nora kann mit Txd5 deine Dame schlagen und gibt dafür höchstens einen Turm. Die Dame ist mehr wert.');
    expect(describeFlaw(trade, false, 'Nora')).toBe('Du kannst mit Txd5 die Dame von Nora schlagen und gibst dafür höchstens einen Turm. Die Dame ist mehr wert.');
    expect(describeFlaw({ kind: 'missedMate', inMoves: 1, answer: '' }, false, 'Coach')).toBe('Der Coach hatte ein Matt in 1 Zug und hat es ausgelassen.');
  });
  it('Remis durch Wiederholung in Gewinnstellung', () => {
    const m = g('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'), s = replay(m);
    const e = Object.fromEntries(m.map((_, i) => [i, an(-600, 'd7d5')]));
    const r = reviewGame(m, { ...e, 8: endedEval(s.ending!) }, 'black', 'Emil');
    expect(r.moments.at(-1)!.text).toBe('Damit endet die Partie unentschieden. Du standest vorher besser.');
  });
  it('Bewertungen bleiben gespeichert und gelten nur für dieselben Züge', () => {
    const s = new Store(':memory:');
    const rec = { id: null, startedAt: 'x', finishedAt: null, playerColor: 'white' as const, opponentId: 'nora', clockSeconds: null, incrementSeconds: 0, whiteMs: null, blackMs: null, helps: [], result: null, endReason: null, moves };
    const id = s.saveGame(rec);
    s.saveEval(id, 2, evals[2]); s.saveEval(id, 2, evals[3]);
    expect(s.evals(id)).toEqual({ 2: evals[3] });
    s.saveGame({ ...rec, id, moves: ['d2d4'] });
    expect(s.evals(id)).toEqual({});
  });
});

describe('mit echtem Stockfish', () => {
  const e = new Engine('resources/engine/stockfish.exe', { Threads: 1, Hash: 32 });
  afterAll(() => e.kill());
  it('wertet eine ganze Partie aus', async () => {
    // Schäfermatt mit vorherigem Damenfehler der Gegenseite
    const m = g('e2e4 e7e5 g1f3 b8c6 f1c4 c6d4 f3e5 d8g5 e5f7 g5g2 h1f1 g2e4 c4e2 d4f3'), ev: Record<number, Analysis> = {};
    for (let i = 0; i <= m.length; i++) { const end = replay(m.slice(0, i)).ending; ev[i] = end ? endedEval(end) : await analyse(e, m.slice(0, i), false); }
    const r = reviewGame(m, ev, 'white', 'Jonas');
    expect(r.moves.length).toBe(14);
    expect(r.moments.some(x => x.ply === 7 && x.mine)).toBe(true);
    expect(r.bot.accuracy!).toBeGreaterThan(r.you.accuracy!);
    for (const x of r.moments) { expect(x.text).not.toMatch(/undefined|null/); console.log(x.ply, x.san, x.text, 'Besser:', x.betterLine.join(' ')); }
  });
});
