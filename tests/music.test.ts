import { describe, expect, it } from 'vitest';
import { midi, PIECES } from '../src/core/music';

describe('Musik', () => {
  it('liest Notennamen', () => { expect(['C4', 'A4', 'F#2', 'Bb3', 'Ab2'].map(midi)).toEqual([60, 69, 42, 58, 44]); });
  it('hat zwei Stücke, die sauber ausklingen', () => {
    expect(PIECES).toHaveLength(2);
    for (const make of PIECES) {
      const p = make(), last = Math.max(...p.notes.map(n => n.at + n.length));
      expect(p.length).toBeGreaterThan(100); expect(p.length).toBeLessThan(200); expect(last).toBeLessThan(p.length - 1.4);
      for (const n of p.notes) { expect(n.at).toBeGreaterThanOrEqual(0); expect(n.length).toBeGreaterThan(0); expect(n.pitch).toBeGreaterThanOrEqual(36); expect(n.pitch).toBeLessThanOrEqual(84); expect(n.force).toBeLessThanOrEqual(0.7); }
    }
  });
  it('spielt Bach mit 34 Takten zu 16 Noten und Schlussakkord', () => {
    const { notes } = PIECES[0]();
    expect(notes).toHaveLength(34 * 16 + 5);
    expect(notes.slice(0, 8).map(n => n.pitch)).toEqual([60, 64, 67, 72, 76, 67, 72, 76]);
  });
});
