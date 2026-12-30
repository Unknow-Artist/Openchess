import { rmSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { puzzleById } from '../src/core/puzzles';
import { addDays, answer, dayKey, daysUntil, dueIds, inDays, type ReviewCard } from '../src/core/reviews';
import { Store } from '../src/main/db';
import data from '../src/shared/puzzles.json';

describe('Zeitplan', () => {
  it('2, 5, 12 und 30 Tage, danach sitzt das Rätsel', () => {
    let c = answer(null, false, '2026-12-30'); const days: number[] = []; let today = '2026-12-30';
    while (c) { days.push(daysUntil(today, c.due)); today = c.due; c = answer(c, true, today); }
    expect(days).toEqual([2, 5, 12, 30]);
  });
  it('ein Fehler beginnt von vorn, zu früh gelöst ändert nichts', () => {
    const c: ReviewCard = { stage: 2, due: '2027-01-10' };
    expect(answer(c, false, '2027-01-10')).toEqual({ stage: 0, due: '2027-01-12' });
    expect(answer(c, true, '2027-01-09')).toBe(c); expect(answer(null, true, '2027-01-09')).toBeNull();
    expect(answer(c, true, '2027-03-01')).toEqual({ stage: 3, due: '2027-03-31' });
  });
  it('rechnet über Monat, Schaltjahr und Zeitumstellung', () => {
    expect(addDays('2026-12-30', 2)).toBe('2027-01-01'); expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    expect(daysUntil('2027-03-27', '2027-03-29')).toBe(2); expect(daysUntil('2027-10-30', '2027-11-01')).toBe(2);
    expect(dayKey(new Date(2027, 0, 5, 0, 5))).toBe('2027-01-05'); expect([0, 1, 5].map(inDays)).toEqual(['heute', 'morgen', 'in 5 Tagen']);
  });
  it('älteste zuerst', () => {
    const m = new Map([['b', { stage: 0, due: '2027-01-02' }], ['a', { stage: 0, due: '2027-01-02' }], ['c', { stage: 1, due: '2027-01-01' }], ['d', { stage: 0, due: '2027-01-03' }]]);
    expect(dueIds(m, '2027-01-02')).toEqual(['c', 'a', 'b']);
  });
  it('jedes Rätsel der App ist über seine Kennung zu finden', () => {
    for (const r of [...data.trail, ...data.daily.flat(), ...data.tactics, ...data.learn.puzzles.flat()]) expect(puzzleById(r[0] as string)?.fen).toBe(r[1]);
    expect(puzzleById('gibtsnicht')).toBeNull();
  });
});

describe('Speicher', () => {
  it('merkt, ändert und entfernt', () => {
    const s = new Store(':memory:');
    s.setReview('a', { stage: 0, due: '2027-01-01' }); s.setReview('a', { stage: 1, due: '2027-01-06' }); s.setReview('b', { stage: 0, due: '2027-01-01' }); s.setReview('b', null);
    expect(s.reviews()).toEqual([['a', { stage: 1, due: '2027-01-06' }]]); s.close();
  });
  it('übernimmt früher falsch gelöste Rätsel aus Version 0.8.0', () => {
    const dir = mkdtempSync(join(tmpdir(), 'openchess-test-')), path = join(dir, 'x.db');
    new Store(path).close();
    const d = new DatabaseSync(path); d.exec("DROP TABLE reviews; DROP TABLE mistakes; ALTER TABLE games DROP COLUMN mined; PRAGMA user_version = 4; INSERT INTO solved_puzzles VALUES ('falsch','2026-12-20T12:00:00.000Z',0),('sauber','2026-12-20T12:00:00.000Z',1)"); d.close();
    const s = new Store(path);
    expect(s.reviews()).toEqual([['falsch', { stage: 0, due: '2026-12-22' }]]); expect(s.solvedPuzzles().length).toBe(2);
    s.close(); rmSync(dir, { recursive: true });
  });
});
