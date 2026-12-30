import { mkdtempSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { currentStep, dailyPuzzles, goal, isSolution, PER_STEP, puzzleAt, stepCount, stepPuzzles, STEPS } from '../src/core/puzzles';
import { replay } from '../src/core/rules';
import { Store } from '../src/main/db';
import data from '../src/shared/puzzles.json';

const steps = Array.from({ length: STEPS }, (_, i) => stepPuzzles(i));

describe('Rätselvorrat', () => {
  it('ist vollständig und ohne Doppelte', () => {
    expect(steps.every(s => s.length === PER_STEP)).toBe(true);
    const ids = [...data.trail, ...data.daily.flat()].map(r => r[0]);
    expect(data.daily.map(d => d.length)).toEqual([1000, 1000, 1000]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('jede Lösung besteht aus gültigen Zügen und endet bei „matt“ wirklich matt', () => {
    for (const [id, fen, moves, , themes] of [...data.trail, ...data.daily.flat()] as [string, string, string, number, string][]) {
      const m = moves.split(' '), end = replay(m, fen);
      expect(m.length % 2, id).toBe(0);
      if (/mateIn/.test(themes)) { expect(end.ending?.reason, id).toBe('Matt'); expect(m.length / 2, id).toBe(+themes.match(/mateIn(\d)/)![1]); }
    }
  });
  it('wird je Kapitel schwerer und passt zum Thema', () => {
    const avg = (i: number) => steps[i].reduce((a, p) => a + p.rating, 0) / PER_STEP;
    for (const c of [0, 8, 16, 24]) for (let k = 1; k < 8; k++) expect(avg(c + k)).toBeGreaterThan(avg(c + k - 1));
    expect(steps.slice(0, 8).flat().every(p => p.themes.includes('mateIn1'))).toBe(true);
    expect(steps.slice(8, 15).flat().every(p => p.themes.includes('fork') || p.themes.includes('pin'))).toBe(true);
    expect(steps.slice(24, 31).flat().every(p => p.themes.includes('mateIn2'))).toBe(true);
  });
});

describe('Lösen', () => {
  it('nimmt die Lösung an und lehnt anderes ab', () => {
    const p = steps[8][0];
    expect(isSolution(p, 1, p.moves[1])).toBe(true);
    const s = puzzleAt(p, 1), wrong = [...s.dests].flatMap(([a, b]) => b.map(x => a + x)).filter(u => !p.moves[1].startsWith(u) && !isSolution(p, 1, u) );
    expect(wrong.length).toBeGreaterThan(5);
  });
  it('nimmt auch ein anderes Matt an', () => {
    const p = { id: 'x', fen: '7k/5ppp/8/8/8/8/8/K2RR3 b - - 0 1', moves: ['h7h6', 'd1d8'], rating: 1, themes: ['mateIn1'] };
    expect(isSolution(p, 1, 'e1e8')).toBe(false);
    const q = { ...p, fen: '6k1/p4ppp/8/8/8/8/8/K2RR3 b - - 0 1', moves: ['a7a6', 'd1d8'] };
    expect(isSolution(q, 1, 'e1e8')).toBe(true); expect(isSolution(q, 1, 'e1e7')).toBe(false);
    expect(goal(q)).toBe('Setze in einem Zug matt');
  });
  it('der Bauer steht auf der ersten offenen Stufe', () => {
    const solved = new Set([...steps[0], ...steps[2]].map(p => p.id));
    expect(currentStep(solved)).toBe(1); expect(stepCount(2, solved)).toBe(5);
    expect(currentStep(new Set(steps.flat().map(p => p.id)))).toBe(STEPS);
  });
  it('täglich drei Rätsel, morgen andere', () => {
    const a = dailyPuzzles(new Date(2026, 11, 30, 1)), b = dailyPuzzles(new Date(2026, 11, 30, 23)), c = dailyPuzzles(new Date(2026, 11, 31));
    expect(a.map(p => p.id)).toEqual(b.map(p => p.id)); expect(a[0].id).not.toBe(c[0].id);
    expect(a[0].rating).toBeLessThan(a[1].rating); expect(a[1].rating).toBeLessThan(a[2].rating);
  });
});

it('Fortschritt bleibt gespeichert, alte Datenbank wird vorher gesichert', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'oc-')), 'a.db');
  let s = new Store(path); s.setSetting('x', 1); s.close();
  const d = new DatabaseSync(path); d.exec('DROP TABLE solved_puzzles; DROP TABLE learned_steps; DROP TABLE reviews; DROP TABLE mistakes; ALTER TABLE games DROP COLUMN mined; PRAGMA user_version = 2'); d.close();
  s = new Store(path);
  s.solvePuzzle('a', false); s.solvePuzzle('a', true); s.solvePuzzle('b', true);
  expect(s.solvedPuzzles().sort()).toEqual(['a', 'b']); expect(s.settings()).toEqual({ x: 1 });
  s.learnStep('figuren'); s.learnStep('figuren'); expect(s.learnedSteps()).toEqual(['figuren']);
  s.close(); expect(existsSync(path + '.v2.bak')).toBe(true);
});
