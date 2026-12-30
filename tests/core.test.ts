import { describe, expect, it } from 'vitest';
import { BOTS, chooseMove, thinkTime } from '../src/core/bots';
import { isPromotion, replay, standardUci, timeoutEnding } from '../src/core/rules';
import { judge, parseInfo, winChance } from '../src/core/uci';
import { Chess } from 'chessops/chess';
import { perft } from 'chessops/debug';
import { parseFen } from 'chessops/fen';
import { Store } from '../src/main/db';

const g = (s: string) => s.split(' ');
const at = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

describe('Regeln', () => {
  it('zählt Züge richtig (Perft)', () => {
    expect(perft(Chess.default(), 3)).toBe(8902);
    expect(perft(at('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), 2)).toBe(2039);
  });
  it('erkennt Matt und schreibt deutsche Notation', () => {
    const s = replay(g('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7'));
    expect(s.sans).toEqual(['e4', 'e5', 'Lc4', 'Sc6', 'Dh5', 'Sf6', 'Dxf7#']);
    expect(s.ending).toEqual({ result: '1-0', reason: 'Matt' });
  });
  it('kann rochieren, auch per König auf Turm', () => {
    const s = replay(g('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'));
    expect(standardUci(s.pos, 'e1h1')).toBe('e1g1');
    expect(replay(g('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1')).fen).toContain('RNBQ1RK1');
  });
  it('kann en passant schlagen und umwandeln', () => {
    expect(replay(g('e2e4 a7a6 e4e5 d7d5 e5d6')).sans.at(-1)).toBe('exd6');
    const m = g('a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 b8c6');
    expect(isPromotion(replay(m).pos, 'b7', 'a8')).toBe(true);
    expect(() => replay([...m, 'b7a8'])).toThrow();
    expect(replay([...m, 'b7a8q']).sans.at(-1)).toBe('bxa8=D');
  });
  it('erkennt Patt', () => {
    const m = g('e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6');
    expect(replay(m).ending).toEqual({ result: '1/2-1/2', reason: 'Patt' });
  });
  it('erkennt dreifache Wiederholung und 50 Züge', () => {
    const loop = g('g1f3 g8f6 f3g1 f6g8');
    expect(replay(loop).ending).toBeNull();
    expect(replay([...loop, ...loop]).ending?.reason).toBe('dreifache Wiederholung');
  });
  it('lehnt ungültige Züge ab', () => { expect(() => replay(['e2e5'])).toThrow(); });
  it('Zeit: Remis, wenn der Gegner nicht mattsetzen kann', () => {
    expect(timeoutEnding(at('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1'), 'white').result).toBe('1/2-1/2');
    expect(timeoutEnding(Chess.default(), 'white').result).toBe('0-1');
  });
});

describe('Stockfish-Ausgaben', () => {
  it('liest Bewertung, Matt und verwirft Schranken', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 1 pv e7e5 g1f3')).toMatchObject({ rank: 2, depth: 12, cp: -35, mate: null, pv: ['e7e5', 'g1f3'] });
    expect(parseInfo('info depth 5 score mate -2 pv a1a2')).toMatchObject({ mate: -2, cp: -9998 });
    expect(parseInfo('info depth 0 score mate 0')!.cp).toBe(-10000);
    expect(parseInfo('info depth 9 score cp 20 lowerbound pv e2e4')).toBeNull();
    expect(parseInfo('info string hallo')).toBeNull();
  });
  it('beurteilt nach Gewinnchance, nicht nach Bauern', () => {
    expect(winChance(0)).toBe(50);
    expect(judge(900, 700, true)).toBe('gut');
    expect(judge(100, -100, true)).toBe('patzer');
    expect(judge(-100, 100, false)).toBe('patzer');
    expect(judge(-9998, 0, false)).toBe('patzer');
  });
});

describe('Bots', () => {
  const line = (uci: string, cp: number, mate: number | null = null) => ({ rank: 1, depth: 1, cp, mate, pv: [uci] });
  const info = () => ({ role: 'pawn', capture: false, check: false });
  it('lassen kein Matt in einem Zug zu', () => {
    for (const r of [0, 0.5, 0.999]) expect(chooseMove([line('a2a3', 0), line('b2b3', -9999, -1)], BOTS[0], info, () => r)).toBe('a2a3');
  });
  it('schwache Bots patzen öfter als starke', () => {
    const lines = [line('a2a3', 0), line('b2b3', -200)];
    const bad = (i: number) => Array.from({ length: 200 }, (_, k) => chooseMove(lines, BOTS[i], info, () => k / 200)).filter(m => m === 'b2b3').length;
    expect(bad(0)).toBeGreaterThan(bad(1)); expect(bad(1)).toBeGreaterThan(bad(2)); expect(bad(2)).toBeGreaterThan(bad(3));
  });
  it('sparen Zeit, wenn die Uhr knapp ist', () => { expect(thinkTime(BOTS[6], 4000)).toBe(100); expect(thinkTime(BOTS[6], null)).toBe(1000); });
});

describe('Speichern', () => {
  it('speichert, aktualisiert und nimmt Züge zurück', () => {
    const s = new Store(':memory:');
    const base = { id: null, startedAt: '2026-12-29', finishedAt: null, playerColor: 'white' as const, opponentId: 'nora', clockSeconds: 180, incrementSeconds: 2, whiteMs: 1, blackMs: 2, helps: ['undo' as const], result: null, endReason: null, moves: g('e2e4 e7e5') };
    const id = s.saveGame(base);
    expect(s.saveGame({ ...base, id, moves: ['d2d4'], result: '1-0', endReason: 'Matt' })).toBe(id);
    expect(s.listGames()).toMatchObject([{ id, moves: ['d2d4'], result: '1-0', helps: ['undo'] }]);
    s.setSetting('x', { a: 1 }); s.setSetting('x', 2);
    expect(s.settings()).toEqual({ x: 2 });
  });
});
