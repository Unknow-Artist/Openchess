import { afterAll, describe, expect, it } from 'vitest';
import { currentLearn, gameGoal, LEARN, LEARN_STEPS, learnPuzzles, pageStart, playoutGoal, TAPS } from '../src/core/learn';
import { motifOf } from '../src/core/coach';
import { isLegal, replay } from '../src/core/rules';
import { Engine } from '../src/main/engine';
import data from '../src/shared/puzzles.json';

const lessons = LEARN_STEPS.flatMap(s => (s.type === 'lesson' ? [s] : [])), quizzes = LEARN_STEPS.flatMap(s => (s.type === 'quiz' ? [s] : []));
const at = (fen: string, move?: string) => replay(move ? [move] : [], fen);

describe('Aufbau', () => {
  it('sechs Kapitel mit je acht Schritten, jedes endet mit einer Partie', () => {
    expect(LEARN.map(c => c.steps.length)).toEqual([8, 8, 8, 8, 8, 8]);
    expect(LEARN.every(c => c.steps.at(-1)!.kind === 'Partie')).toBe(true);
    expect(new Set(LEARN_STEPS.map(s => s.id)).size).toBe(48);
    expect(currentLearn(new Set(['figuren', 'schach']))).toBe(1); expect(currentLearn(new Set(LEARN_STEPS.map(s => s.id)))).toBe(48);
  });
  it('Rätsel sind neu, gültig und vollständig', () => {
    const all = [...data.trail, ...data.daily.flat(), ...data.tactics, ...data.learn.puzzles.flat()];
    expect(data.learn.puzzles.map(s => s.length)).toEqual(Array(9).fill(5));
    expect(new Set(all.map(r => r[0])).size).toBe(all.length);
    for (let i = 0; i < 9; i++) for (const p of learnPuzzles(i)) { const e = replay(p.moves, p.fen); if (i === 0) expect(e.ending?.reason, p.id).toBe('Matt'); }
  });
  it('genau eine Figur ist umsonst zu haben', () => {
    expect(TAPS.length).toBe(6);
    for (const [fen, sq] of TAPS) {
      const s = at(fen), free = new Set<string>();
      for (const [a, bs] of s.dests) for (const b of bs) {
        const target = s.fen !== at(fen, a + b).fen && replay([], fen).pos.board, idx = 'abcdefgh'.indexOf(b[0]) + 8 * (+b[1] - 1);
        if (!target || !target.occupied.has(idx) || target.get(idx)!.color === s.turn) continue;
        if (![...at(fen, a + b).dests.values()].flat().includes(b)) free.add(b);
      }
      expect([...free], fen).toEqual([sq]);
    }
  });
});

describe('Lektionen', () => {
  it('jeder verlangte Zug ist gültig, Hinweise passen zu möglichen Zügen', () => {
    for (const l of lessons) l.pages.forEach((p, i) => {
      const st = pageStart(l.pages, i), s = replay(st.moves, st.fen), name = `${l.id} ${i}`;
      if (!p.move) return;
      for (const m of p.move) expect(isLegal(s.pos, m), `${name} ${m}`).toBe(true);
      for (const m of Object.keys(p.wrong ?? {})) { expect(isLegal(s.pos, m), `${name} ${m}`).toBe(true); expect(p.move).not.toContain(m); }
      if (p.reply) replay([...st.moves, p.move[0], p.reply], st.fen);
      const next = l.pages[i + 1];
      if (next && !next.fen && !next.line) expect(p.move.length, name).toBe(1);
      if (/matt!|^Setz matt|Setz den König matt/i.test(p.text) && !/Weiß droht/.test(p.text)) for (const m of p.move) expect(replay([...st.moves, m], st.fen).ending?.reason, name).toBe('Matt');
    });
  });
  it('Aussagen über Patt und Verbote stimmen', () => {
    expect(at('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').ending?.reason).toBe('Patt');
    expect(at('7k/4Q3/5K2/8/8/8/8/8 w - - 0 1', 'e7f7').ending?.reason).toBe('Patt');
    expect(isLegal(at('4kr2/8/8/8/8/8/8/4K2R w K - 0 1').pos, 'e1g1')).toBe(false);
    const s = at('4r2k/8/8/8/8/8/3P1P2/3QKB2 w - - 0 1'); expect([...s.dests].flatMap(([a, b]) => b.map(x => a + x)).sort()).toEqual(['d1e2', 'f1e2']);
    // Abgewehrte Mattdrohungen lassen kein Matt in einem Zug mehr zu, die genannten Fehler schon
    const mates = (fen: string, m: string) => { const a = at(fen, m); return [...a.dests].some(([x, ys]) => ys.some(y => replay([m, x + y], fen).ending?.reason === 'Matt')); };
    const d = lessons.find(l => l.id === 'drohungen')!;
    for (const p of d.pages) for (const m of p.move!) expect(mates(p.fen!, m), m).toBe(false);
    expect(mates(d.pages[0].fen!, 'g8f6')).toBe(true); expect(mates(d.pages[2].fen!, 'e5c4')).toBe(true);
  });
});

describe('Ziele', () => {
  const g = (moves: string, result: never | null = null, playerColor: 'white' | 'black' = 'white') => ({ moves: moves.split(' ').filter(Boolean), playerColor, result });
  it('Rochade bis Zug 10', () => {
    expect(gameGoal('castle', g('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'))).toBe('open');
    expect(gameGoal('castle', g('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1'))).toBe('done');
    expect(gameGoal('castle', g('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1', null, 'black'))).toBe('open');
    expect(gameGoal('castle', g(Array(5).fill('g1f3 g8f6 f3g1 f6g8').join(' ')))).toBe('failed');
  });
  it('keine Figur verlieren', () => {
    const shuffle = Array(8).fill('b1c3 b8c6 c3b1 c6b8').join(' ').split(' ');
    expect(gameGoal('material', { ...g(''), moves: shuffle.slice(0, 29) })).toBe('open'); expect(gameGoal('material', { ...g(''), moves: shuffle.slice(0, 30) })).toBe('done');
    const lost = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7', ...Array(7).fill('g1f3 g8f6 f3g1 f6g8').join(' ').split(' ')];
    expect(gameGoal('material', { ...g(''), moves: lost.slice(0, 30) })).toBe('failed');
    expect(gameGoal('win', g('e2e4', '0-1' as never))).toBe('failed'); expect(gameGoal('win', g('e2e4', '1-0' as never))).toBe('done');
  });
  it('Figur Vorsprung, erst nach der Antwort des Gegners', () => {
    const m = 'e2e4 e7e5 g1f3 d8h4 f3h4 a7a6'; // Dame gewonnen
    expect(gameGoal('lead', g(m.split(' ').slice(0, 5).join(' ')))).toBe('open'); expect(gameGoal('lead', g(m))).toBe('done');
    expect(gameGoal('lead', g('e2e4 e7e5 g1f3 b8c6 f3e5 c6e5'))).toBe('open');
    expect(gameGoal('lead', g('e2e4 e7e5', '0-1' as never))).toBe('failed'); expect(gameGoal('lead', g(m, '0-1' as never))).toBe('done');
    expect(gameGoal('lead', g('e2e4 e7e5 d1h5 g8f6 a2a3 f6h5 a3a4', null, 'black'))).toBe('done');
  });
  it('gute und schlechte Läufer: Farbe der meisten eigenen Bauern', () => {
    for (const x of quizzes.find(q => q.id === 'laeufer')!.questions) {
      const b = at(x.fen).pos.board, sq = [...b.bishop][0], color = b.get(sq)!.color, dark = (s: number) => ((s >> 3) + s) % 2 === 0;
      const same = [...b.pieces(color, 'pawn')].filter(s => dark(s) === dark(sq)).length, all = b.pieces(color, 'pawn').size();
      expect(b.bishop.size()).toBe(1); expect(same / all > 0.6 ? 1 : same / all < 0.4 ? 0 : -1, x.fen).toBe(x.right);
    }
  });
  it('Ausspielen: geschlagene Dame zählt nicht, Patt ist verfehlt', () => {
    const f = '8/3kP3/8/8/8/8/8/K7 w - - 0 1';
    expect(playoutGoal('promote', at(f, 'e7e8q'))).toBe('open'); expect(playoutGoal('promote', replay(['e7e8q', 'd7e8'], f))).toBe('failed');
    expect(playoutGoal('promote', replay(['e7e8q', 'd7d6'].slice(0, 0), '4Q3/8/3k4/8/8/8/8/K7 w - - 0 1'))).toBe('done');
    expect(playoutGoal('mate', at('7k/4Q3/5K2/8/8/8/8/8 w - - 0 1', 'e7f7'))).toBe('failed');
  });
});

describe('Stockfish bestätigt', () => {
  const e = new Engine('resources/engine/stockfish.exe', { Threads: 1, Hash: 64 });
  afterAll(() => e.kill());
  // Bewertung aus Sicht von Weiß
  const evalOf = async (fen: string, moves: string[] = [], depth = 16) => { const s = replay(moves, fen); if (s.ending) return s.ending.result === '1-0' ? 10000 : s.ending.result === '0-1' ? -10000 : 0; return (await e.search({ position: `fen ${s.fen}`, go: `depth ${depth}` })).lines[0].cp * (s.turn === 'white' ? 1 : -1); };
  it('Quizantworten', async () => {
    for (const q of quizzes) for (const x of q.questions) {
      if (q.id === 'mattpatt') expect(['Matt', 'Patt', undefined].indexOf(at(x.fen).ending?.reason), x.fen).toBe(x.right);
      else if (q.id === 'remis') { const cp = await evalOf(x.fen, [], 24); expect(cp > 400 ? 0 : Math.abs(cp) < 60 ? 1 : -1, `${x.fen} ${cp}`).toBe(x.right); }
      else if (q.id === 'laeufer') continue;
      else if (q.id === 'motiv') { const s = at(x.fen), { pv } = (await e.search({ position: `fen ${x.fen}`, go: 'depth 16' })).lines[0]; expect(['fork', 'pin', 'skewer'].indexOf(motifOf(s.pos, pv) ?? ''), `${x.fen} ${pv.join(' ')}`).toBe(x.right); expect(x.why, x.fen).toContain(replay([pv[0]], x.fen).sans[0]); }
      else { const v = await Promise.all(x.options.map(o => evalOf(x.fen, [o.move!]))); const gap = v[x.right] - v[1 - x.right]; expect(gap, `${x.options[x.right].text} ${v}`).toBeGreaterThan(q.id === 'sicher' ? 200 : 40); x.options.forEach(o => expect(replay([o.move!], x.fen).sans[0]).toBe(o.text)); }
    }
  }, 60000);
  it('verlangte Züge sind gut', async () => {
    const weak: string[] = [];
    for (const l of lessons) for (let i = 0; i < l.pages.length; i++) {
      const p = l.pages[i], st = pageStart(l.pages, i); if (!p.move) continue;
      const s = replay(st.moves, st.fen), sign = s.turn === 'white' ? 1 : -1, before = await evalOf(s.fen, [], 14) * sign;
      for (const m of p.move) { const after = await evalOf(s.fen, [m], 14) * sign; const bad = (a: number, b: number) => Math.min(a, 600) - Math.min(b, 600) > 80; /* ab 600 ist beides klar gewonnen */
        // Bei Verdacht tiefer nachrechnen, weil kurze Suchen schwanken
        if (bad(before, after) && bad(await evalOf(s.fen, [], 20) * sign, await evalOf(s.fen, [m], 20) * sign)) weak.push(`${l.id} ${i} ${m}: ${before} -> ${after}`); }
    }
    console.log('Schwächere Züge:', weak); expect(weak.filter(w => !/^(morphy|reti|capablanca)/.test(w))).toEqual([]);
  }, 60000);
  it('Ausspielen beginnt gewonnen, aber nicht geschenkt', async () => {
    for (const s of LEARN_STEPS) if (s.type === 'playout') {
      expect(await evalOf(s.fen, [], 22), s.id).toBeGreaterThan(400);
      for (const [a, bs] of at(s.fen).dests) for (const b of bs) expect(at(s.fen, a + b).ending, s.id + a + b).toBeNull();
    }
  }, 30000);
});
