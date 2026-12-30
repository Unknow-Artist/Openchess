import { afterAll, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findMistakes, isOwn, PER_GAME, suspects, type Mistake } from '../src/core/mistakes';
import { endedEval } from '../src/core/review';
import { isLegal, replay } from '../src/core/rules';
import { Store } from '../src/main/db';
import { Engine } from '../src/main/engine';
import { analyse, botMove, DEEP_MS } from '../src/main/play';
import type { Analysis, GameRecord } from '../src/shared/types';

const e = new Engine('resources/engine/stockfish.exe', { Threads: 2, Hash: 64 });
afterAll(() => e.kill());
const game = (moves: string[], playerColor: 'white' | 'black' = 'white'): GameRecord => ({ id: null, startedAt: '2026-12-30T10:00:00Z', finishedAt: null, playerColor, opponentId: 'nora', clockSeconds: null, incrementSeconds: 0, whiteMs: null, blackMs: null, helps: [], result: '1-0', endReason: 'Matt', moves });
const evaluate = async (moves: string[], ms: number) => {
  const out: Record<number, Analysis> = {};
  for (let i = 0; i <= moves.length; i++) { const { ending } = replay(moves.slice(0, i)); out[i] = ending ? endedEval(ending) : await analyse(e, moves.slice(0, i), false, ms); }
  return out;
};
const deep = (m: string[]) => analyse(e, m, false, DEEP_MS);

it('findet die eingestellte Dame und nur Fehler der eigenen Farbe', async () => {
  const moves = 'e2e4 e7e5 d1h5 b8c6 h5f7 e8f7'.split(' '), evals = await evaluate(moves, 200);
  const [m, ...rest] = (await findMistakes(game(moves), evals, 'Nora', deep))!;
  expect(rest).toEqual([]); expect(m).toMatchObject({ played: 'h5f7', san: 'Dxf7+', color: 'white', prior: moves.slice(0, 4) });
  expect(isOwn(m.id)).toBe(true); expect(m.text).toContain('Nora'); expect(m.bestSan).not.toBe('');
  expect(await findMistakes(game(moves, 'black'), evals, 'Nora', deep)).toEqual([]);
  expect(await findMistakes(game(moves), evals, 'Nora', deep, () => false)).toBeNull();
}, 30000);

it('Bot-Partien: höchstens drei, alle bestätigt und lösbar', async () => {
  let found = 0;
  for (const [a, b] of [['emil', 'nora'], ['nora', 'emil']]) {
    const moves: string[] = [];
    while (moves.length < 44) { const m = await botMove(e, moves.length % 2 ? b : a, moves, 1000); if (!m) break; moves.push(m); if (replay(moves).ending) break; }
    const g = game(moves, a === 'emil' ? 'white' : 'black'), evals = await evaluate(moves, 80), list = (await findMistakes(g, evals, 'Nora', deep))!;
    expect(list.length).toBeLessThanOrEqual(PER_GAME); expect(suspects(g, evals).length).toBeGreaterThanOrEqual(list.length);
    for (const m of list) {
      const s = replay(m.prior); expect(s.turn).toBe(g.playerColor); expect(isLegal(s.pos, m.best)).toBe(true); expect(m.best).not.toBe(m.played); expect(m.text).not.toBe('');
      console.log(`${m.san}: ${m.text} Besser: ${m.line.join(' ')}`);
    }
    found += list.length;
  }
  expect(found).toBeGreaterThan(0);
}, 120000);

it('Speicher: Fehler, Termin und Partie zusammen, geschafft heißt weg', () => {
  const s = new Store(':memory:'), id = s.saveGame(game(['e2e4'])); s.saveGame({ ...game(['d2d4']), result: null });
  const m = { id: 'p:x', played: 'e2e4' } as Mistake;
  expect(s.unminedGames().map(g => g.id)).toEqual([id]);
  s.saveMistakes(id, [[m, { stage: 0, due: '2027-01-01' }]]);
  expect(s.unminedGames()).toEqual([]); expect(s.mistakes()).toEqual([m]); expect(s.reviews()).toEqual([['p:x', { stage: 0, due: '2027-01-01' }]]);
  s.setReview('p:x', null); expect(s.mistakes()).toEqual([]); expect(s.reviews()).toEqual([]); s.close();
});

it('Update aus 0.9.0: nur die letzten fünf Partien, offene bleiben offen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'openchess-test-')), path = join(dir, 'x.db'), old = new Store(path);
  old.saveGame({ ...game(['e2e4']), result: null }); for (let i = 0; i < 8; i++) old.saveGame(game(['e2e4'])); old.setReview('r', { stage: 1, due: '2027-01-01' }); old.close();
  const d = new DatabaseSync(path); d.exec('DROP TABLE mistakes; ALTER TABLE games DROP COLUMN mined; PRAGMA user_version = 5'); d.close();
  const s = new Store(path); expect(s.unminedGames().map(g => g.id)).toEqual([9, 8, 7, 6, 5]); expect(s.reviews().length).toBe(1); expect(existsSync(path + '.v5.bak')).toBe(true);
  s.saveGame({ ...game(['e2e4']), id: 1 }); expect(s.unminedGames().map(g => g.id)).toContain(1);
  s.close(); rmSync(dir, { recursive: true });
});
