import { afterAll, describe, expect, it } from 'vitest';
import { gain } from '../src/core/coach';
import { idea, PER_LEVEL, tacticPuzzles } from '../src/core/puzzles';
import { replay } from '../src/core/rules';
import { MOTIFS } from '../src/core/tactics';
import { Engine } from '../src/main/engine';
import data from '../src/shared/puzzles.json';

const all = MOTIFS.map((m, i) => ({ m, levels: [0, 1, 2].map(l => tacticPuzzles(i, l)) }));

describe('Übungen', () => {
  it('sind vollständig, passen zum Motiv und werden schwerer', () => {
    expect(data.tactics.length).toBe(7 * 3 * PER_LEVEL);
    for (const { m, levels } of all) {
      expect(levels.flat().every(p => p.themes.includes(m.theme)), m.name).toBe(true);
      const avg = levels.map(l => l.reduce((a, p) => a + p.rating, 0) / l.length);
      expect(avg[0]).toBeLessThan(avg[1]); expect(avg[1]).toBeLessThan(avg[2]);
    }
    // Die gemischte Reihe enthält je Schwierigkeit alle sechs Motive
    for (const l of [0, 1, 2]) expect(new Set(tacticPuzzles(6, l).flatMap(p => p.themes).filter(t => MOTIFS.some(m => m.theme === t))).size).toBe(6);
  });
  it('haben gültige Lösungen und kommen nur einmal vor', () => {
    const ids = [...data.trail, ...data.daily.flat(), ...data.tactics].map(r => r[0]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [id, fen, moves, , themes] of data.tactics as [string, string, string, number, string][]) {
      const end = replay(moves.split(' '), fen);
      if (/mateIn/.test(themes)) expect(end.ending?.reason, id).toBe('Matt');
    }
  });
  it('nennen nach dem Lösen das passende Motiv', () => {
    for (const { m, levels } of all) for (const p of levels.flat()) expect(idea(p, m.theme), p.id).toContain({ fork: 'Gabel', pin: 'Fesselung', skewer: 'Spieß', discoveredAttack: 'Abzug', capturingDefender: 'Verteidiger', backRankMate: 'Grundreihe' }[m.theme]);
  });
});

describe('Erklärungen am Brett', () => {
  const e = new Engine('resources/engine/stockfish.exe', { Threads: 1, Hash: 32 });
  afterAll(() => e.kill());
  it('sind gültig, und Stockfish hält den gezeigten Zug für den besten', async () => {
    for (const m of MOTIFS) {
      const moves = m.demo.slice(1).map(s => s.move!), start = replay([], m.fen), end = replay(moves, m.fen);
      expect((await e.search({ position: `fen ${m.fen}`, go: 'movetime 400' })).best, m.name).toBe(moves[0]);
      if (m.theme === 'backRankMate') expect(end.ending?.reason).toBe('Matt'); else expect(gain(start.pos, moves), m.name).toBeGreaterThanOrEqual(3);
    }
  });
});
