import { describe, expect, it } from 'vitest';
import { replay } from '../src/core/rules';
import { gainFor, LENGTH, isEffect, samples, soundFor, soundOf, type Effect, type Sound } from '../src/core/sound';

const step = (moves: string, fen?: string) => { const m = moves.split(' '); return soundFor(replay(m.slice(0, -1), fen), replay(m, fen)); };
describe('Töne', () => {
  it('unterscheidet Zug, Schlagen und Schach', () => {
    expect(step('e2e4')).toBe('move');
    expect(step('e2e4 d7d5 e4d5')).toBe('capture');
    expect(step('e2e4 e7e5 d1h5 b8c6 h5f7')).toBe('check');
    expect(step('e2e4 a7a6 e4e5 d7d5 e5d6')).toBe('capture'); // en passant
    expect(step('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1')).toBe('move'); // Rochade
    expect(step('a7a8q', '8/P7/8/8/8/2k5/8/K7 w - - 0 1')).toBe('move');
    expect(step('a7a8n', '8/P7/8/8/8/2k5/8/K7 w - - 0 1')).toBe('move');
  });
  it('kennt den Ton schon beim Loslassen', () => {
    for (const moves of ['e2e4', 'e2e4 d7d5 e4d5', 'e2e4 e7e5 d1h5 b8c6 h5f7', 'e2e4 a7a6 e4e5 d7d5 e5d6', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1']) {
      const m = moves.split(' '), u = m.at(-1)!;
      expect(soundOf(replay(m.slice(0, -1)), u.slice(0, 2), u.slice(2, 4))).toEqual({ kind: step(moves), fen: replay(m).fen });
    }
    expect(soundOf(replay([], '8/P7/8/8/8/2k5/8/K7 w - - 0 1'), 'a7', 'a8')).toBeNull();
  });
  it('bleibt still bei Zurück, Sprüngen und gleicher Stellung', () => {
    const at = (m: string) => replay(m ? m.split(' ') : []);
    expect(soundFor(at('e2e4'), at(''))).toBeNull();
    expect(soundFor(at('e2e4 e7e5'), at('e2e4'))).toBeNull();
    expect(soundFor(at('e2e4'), at('e2e4'))).toBeNull();
    expect(soundFor(at(''), at('e2e4 e7e5'))).toBeNull();
    expect(soundFor(at('e2e4'), at('d2d4'))).toBeNull();
  });
  it('rechnet den Regler in Verstärkung um', () => {
    expect([0, 50, 100].map(gainFor)).toEqual([0, 0.25, 1]); expect(gainFor(250)).toBe(1); expect(gainFor(-5)).toBe(0);
  });
  it('ist bei Zügen sofort am lautesten', () => {
    for (const kind of ['move', 'capture', 'check'] as Sound[]) {
      const s = samples(kind, 48000), abs = s.map(Math.abs), peak = Math.max(...abs);
      expect(abs.indexOf(peak) / 48).toBeLessThan(5);
    }
  });
  it('ist kurz, hörbar, übersteuert nicht und endet weich', () => {
    for (const kind of Object.keys(LENGTH) as (Sound | Effect)[]) for (const rate of [44100, 48000]) {
      const s = samples(kind, rate), peak = s.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
      expect(s.length / rate).toBeLessThan(isEffect(kind) ? 1.05 : 0.5); expect(peak).toBeGreaterThan(0.2); expect(peak).toBeLessThan(0.95); expect(Math.abs(s.at(-1)!)).toBeLessThan(0.001);
    }
  });
});
