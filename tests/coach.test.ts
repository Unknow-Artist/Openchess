import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSquare } from 'chessops/util';
import { afterAll, describe, expect, it } from 'vitest';
import { botById, coachId, estimateElo } from '../src/core/bots';
import { describeFlaw, diagnose, explainMistake, gain, isBlunder, motifOf, needsSecondLook, tipFor } from '../src/core/coach';
import { tacticPuzzles } from '../src/core/puzzles';
import { isLegal, replay } from '../src/core/rules';
import { judge } from '../src/core/uci';
import { Engine } from '../src/main/engine';
import { analyse, botMove } from '../src/main/play';
import type { Analysis } from '../src/shared/types';

const g = (s: string) => s.split(' ').filter(Boolean);
const at = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const an = (o: Partial<Analysis>): Analysis => ({ cp: 0, mate: null, best: null, threat: null, pv: [], threatPv: [], ...o });

describe('Erklärungen', () => {
  it('ungedeckte Dame, mit richtigem Artikel', () => {
    const t = explainMistake(replay(g('e2e4 e7e5 d1h5 b8c6')).pos, 'h5h7', an({ pv: ['h8h7'] }), an({})).text;
    expect(t).toContain('Deine Dame auf h7 ist nicht gedeckt. Mit Txh7 nehme ich sie');
  });
  it('Matt zugelassen, in beiden Farben', () => {
    expect(explainMistake(replay(g('f2f3 e7e5')).pos, 'g2g4', an({ mate: -1, pv: ['d8h4'] }), an({})).text).toContain('Dh4# setze ich dich sofort matt');
    expect(explainMistake(replay(g('e2e4 e7e5 f1c4 b8c6 d1h5')).pos, 'g8f6', an({ mate: 1, pv: ['h5f7'] }), an({})).text).toContain('Dxf7#');
  });
  it('Springergabel auf König und Turm', () => {
    // Schwarz droht Sc2+ mit Angriff auf Ke1 und Ta1
    const p = at('4k3/8/8/8/3n4/8/7P/R3K3 w - - 0 1');
    expect(explainMistake(p, 'h2h3', an({ pv: ['d4c2', 'e1d2', 'c2a1'] }), an({})).text).toContain('greift mein Springer deinen König auf e1 und deinen Turm auf a1 gleichzeitig an');
  });
  it('Doppelangriff der Dame auf ungedeckte Ziele', () => {
    const t = explainMistake(replay(g('e2e4 e7e5 g1f3 b8c6 f1c4 c6d4')).pos, 'f3e5', an({ pv: g('d8g5 e5f7 g5g2 h1f1 g2e4') }), an({})).text;
    expect(t).toContain('Nach Dg5 greift meine Dame deinen Springer auf e5 und deinen Bauern auf g2 gleichzeitig an');
  });
  it('Patt und verpasstes Matt', () => {
    expect(explainMistake(at('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'), 'f1f7', an({}), an({ mate: 1, pv: ['f1f8'] })).title).toContain('patt');
    expect(explainMistake(at('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'), 'f1a1', an({ pv: ['h8g8'] }), an({ mate: 1, pv: ['f1f8'] })).title).toContain('lässt ein Matt aus');
  });
  it('Spieß, Fesselung und gefesselter Verteidiger', () => {
    const say = (fen: string, mv: string) => { const m = g(mv), p = at(fen), line = an({ pv: m.slice(1) }); return [explainMistake(p, m[0], line, an({})).text, describeFlaw(diagnose(p, m[0], line, an({})), true, 'Nora'), describeFlaw(diagnose(p, m[0], line, an({})), false, 'Nora')]; };
    const s = say('4n3/p4ppp/1pPk4/3pP3/P2K4/8/4B1PP/8 b - - 0 28', 'd6c6 e2b5 c6c7 b5e8');
    expect(s[0]).toContain('Lb5+ ist ein Spieß: Mein Läufer greift deinen König auf c6 an. Weicht er aus, schlage ich dahinter deinen Springer auf e8');
    const p = say('r3k2r/1b1p1ppp/pqnBp3/1pb5/4P3/1BN2P2/PPPQ2PP/R3K2R w KQkq - 3 13', 'e1c1 c5e3 c1b1 e3d2');
    expect(p[0]).toContain('Deine Dame auf d2 darf nicht wegziehen, weil dahinter dein König auf c1 steht');
    const d = say('r5k1/2r2pp1/2n4p/3p4/p2P4/2PB4/1PK2P1P/R3R3 w - - 4 28', 'd3b5 c6d4 c2d1 d4b5');
    expect(d[0]).toContain('Dein Bauer auf c3 ist gefesselt und kann d4 nicht wirklich decken');
    for (const t of [...s, ...p, ...d]) { expect(t).not.toMatch(/undefined|null|  /); console.log(t); }
  });
  const from = (fen: string, moves: string[]) => { const p = at(fen), line = an({ pv: moves.slice(1) }), f = diagnose(p, moves[0], line, an({})); return { f, all: [explainMistake(p, moves[0], line, an({})).text, describeFlaw(f, true, 'Nora'), describeFlaw(f, false, 'Coach')] }; };
  it('Abzug auf die Dame und Abzugsschach', () => {
    // Der Läufer zieht mit Schach weg, dahinter greift die Dame die Dame an
    const a = from('r4rk1/pp3ppp/8/3q4/8/3B4/PP3PPP/3QR1K1 b - - 0 1', ['a7a6', 'd3h7', 'g8h7', 'd1d5']);
    expect(a.all[0]).toContain('Lxh7+ ist ein Abzug: Mein Läufer gibt die Linie frei, und meine Dame auf d1 greift deine Dame auf d5 an');
    // Der Springer gibt die e-Linie frei: Schach vom Turm, dann fällt die Dame
    const b = from('4k3/pp6/8/1q6/4N3/8/PP3PPP/4R1K1 b - - 0 1', ['a7a6', 'e4c3', 'e8f7', 'c3b5']);
    expect(b.f).toMatchObject({ kind: 'discovered', prey: { role: 'queen' } }); expect(b.all[0]).toContain('mein Turm auf e1 gibt Schach. Während du darauf reagierst, schlage ich deine Dame auf b5');
    // Dieselbe Linie, aber nichts wird geschlagen: kein Abzug
    expect(from('4k3/pp6/8/1q6/4N3/8/PP3PPP/4R1K1 b - - 0 1', ['a7a6', 'e4c3', 'e8f7', 'a2a3']).f.kind).not.toBe('discovered');
    for (const t of [...a.all, ...b.all]) { expect(t).not.toMatch(/undefined|null|  /); console.log(t); }
  });
  it('Grundreihenmatt nur, wenn die eigenen Bauern den Weg versperren', () => {
    const say = (fen: string, mv: string) => { const m = g(mv); return explainMistake(at(fen), m[0], an({ mate: 1, pv: m.slice(1) }), an({})).text; };
    expect(say('6k1/pp3ppp/8/8/8/8/PP3PPP/4R1K1 b - - 0 1', 'a7a6 e1e8')).toContain('auf der Grundreihe matt. Deine eigenen Bauern versperren');
    // Hier hält ein zweiter Turm den König unten, nicht die Bauern
    expect(say('6k1/1R6/p7/8/8/8/PP3PPP/4R1K1 b - - 0 1', 'a6a5 e1e8')).not.toContain('Grundreihe');
    expect(explainMistake(at('6k1/pp3ppp/8/8/8/8/PP3PPP/4R1K1 w - - 0 1'), 'a2a3', an({ pv: ['a7a6'] }), an({ mate: 1, pv: ['e1e8'] })).text).toContain('Meine eigenen Bauern');
    expect(tipFor(at('6k1/pp3ppp/8/8/8/8/PP3PPP/4R1K1 w - - 0 1'), an({ mate: 1, best: 'e1e8', pv: ['e1e8'] })).text).toContain('eingesperrt');
    expect(tipFor(at('6k1/pp3ppp/8/8/8/8/PP3PPP/4R1K1 b - - 0 1'), an({ best: 'a7a6', pv: ['a7a6'], threat: 'e1e8', threatPv: ['e1e8'] })).text).toContain('Wie gibst du ihm Luft?');
  });
  it('erkennt beide Motive in echten Rätseln', () => {
    const run = (motif: number) => [0, 1, 2].flatMap(l => tacticPuzzles(motif, l)).map(p => { const k = Number(p.themes.find(t => /^mateIn/.test(t))?.at(-1) ?? 0), pos = at(p.fen); return { p, f: diagnose(pos, p.moves[0], an({ pv: p.moves.slice(1), mate: k ? (pos.turn === 'white' ? -k : k) : null }), an({})) }; });
    expect(run(3).filter(x => x.f.kind === 'discovered').length).toBeGreaterThanOrEqual(18);
    expect(run(5).every(x => x.f.kind === 'mated' && x.f.backRank)).toBe(true);
    let plans = 0, tips = 0;
    for (const { p } of run(3)) {
      const s = replay(p.moves.slice(0, 1), p.fen), tip = tipFor(s.pos, an({ best: p.moves[1], pv: p.moves.slice(1) })); if (tip.title.includes('Abzug')) { tips++; expect(tip.title + tip.text).not.toContain(p.moves[1].slice(2, 4)); }
      const f = s.fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-';
      if (s.check) continue;
      let mine; try { mine = at(f.join(' ')); } catch { continue; /* mit der falschen Seite am Zug nicht erlaubt */ }
      // Ein ruhiger Zug ohne Schlagen und Schach, damit nur die Drohung zählt
      const quiet = [...mine.allDests()].flatMap(([a, to]) => [...to].filter(b => !mine.board.occupied.has(b)).map(b => makeSquare(a) + makeSquare(b)))[0];
      const t = tipFor(mine, an({ best: quiet, pv: [quiet], threat: p.moves[1], threatPv: p.moves.slice(1) }));
      if (t.title.includes('plane einen Abzug')) { plans++; expect(t.text).not.toMatch(/undefined|null/); if (plans < 3) console.log('Abzug-Warnung:', t.text); }
    }
    console.log('Abzüge: Tipps', tips, 'Warnungen', plans); expect(tips).toBeGreaterThanOrEqual(18); expect(plans).toBeGreaterThan(0);
  });
  it('nennt kein Motiv ohne Materialgewinn', () => {
    expect(motifOf(replay(g('e2e4 e7e5 g1f3 b8c6')).pos, g('f1b5 a7a6 b5c6 d7c6'))).toBeNull();
  });
  it('rechnet bei Verdacht nach und warnt nur bei Patzern', () => {
    const a = an({ cp: 0, best: 'd2d4' }), ok = an({ cp: -20 }), knapp = an({ cp: -130 }), schlimm = an({ cp: -600 });
    expect([ok, knapp, schlimm].map(b => needsSecondLook('e2e4', a, b, true, null))).toEqual([false, true, true]);
    expect([ok, knapp, schlimm].map(b => isBlunder('e2e4', a, b, true, null))).toEqual([false, false, true]);
    expect(needsSecondLook('d2d4', a, schlimm, true, null)).toBe(false);
  });
  it('rechnet einen Abtausch zu Ende', () => {
    expect(gain(replay(g('e2e4 d7d5')).pos, g('e4d5 d8d5 b1c3 d5a5'))).toBe(0);
  });
});

describe('Tipps', () => {
  it('verraten den Zug nie', () => {
    for (const [m, best] of [['', 'e2e4'], ['e2e4 e7e5', 'g1f3'], ['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5', 'e1g1']] as const) {
      const pos = replay(g(m)).pos, t = tipFor(pos, an({ best, pv: [best] }));
      expect(t.title + t.text).not.toContain(best.slice(2));
      expect(t.text.length).toBeGreaterThan(10);
    }
  });
  it('warnen vor Matt', () => {
    expect(tipFor(replay(g('e2e4 e7e5 f1c4 b8c6 d1h5')).pos, an({ best: 'g7g6', pv: ['g7g6'], threat: 'h5f7', threatPv: ['h5f7'] })).title).toContain('drohe matt');
  });
});

describe('Stärke', () => {
  it('passt sich an Ergebnisse an', () => {
    const game = (result: string, moves = 20) => ({ opponentId: 'jonas', playerColor: 'white', result, moves: Array(moves).fill('x') });
    expect(estimateElo([])).toBe(700);
    expect(estimateElo([game('1-0')])).toBeGreaterThan(750);
    expect(estimateElo([game('0-1')])).toBeLessThan(700);
    expect(estimateElo([game('0-1', 4)])).toBe(700);
    expect(botById(coachId('passend', 850)).weak!.temp).toBeCloseTo(85);
    expect(botById(coachId('fordernd', 1300)).uciElo).toBe(1600);
  });
});

describe('mit echtem Stockfish', () => {
  const e = new Engine('resources/engine/stockfish.exe', { Threads: 1, Hash: 32 });
  afterAll(() => e.kill());
  it('erkennt Patzer, lässt gute Züge durch und erklärt etwas', async () => {
    const cases: [string, string, boolean][] = [['e2e4 e7e5 d1h5 b8c6', 'h5f7', true], ['f2f3 e7e5', 'g2g4', true], ['e2e4 e7e5 g1f3 b8c6 f1c4 c6d4', 'f3g5', true], ['e2e4 e7e5', 'g1f3', false], ['', 'd2d4', false], ['e2e4 e7e5 f1c4 b8c6 d1h5', 'g8f6', true]];
    for (const [m, move, bad] of cases) {
      const s = replay(g(m)), a = await analyse(e, g(m), true), b = await analyse(e, [...g(m), move], false);
      expect(judge(a.cp, b.cp, s.turn === 'white') === 'patzer', `${m} ${move}`).toBe(bad);
      console.log(`${move}: Tipp „${tipFor(s.pos, a).title}“`, bad ? explainMistake(s.pos, move, b, a).text : '');
    }
  });
  it('spielt in jeder Stärke gültig, Tipps laufen durch ganze Partien', async () => {
    for (const elo of [400, 850, 1500]) {
      const id = coachId('passend', elo), moves: string[] = [];
      while (moves.length < 40 && !replay(moves).ending) {
        const s = replay(moves), a = await analyse(e, moves, true, 40), t = tipFor(s.pos, a);
        expect(t.title + t.text).not.toMatch(/undefined|null/);
        const u = (await botMove(e, id, moves, 2000))!;
        expect(isLegal(s.pos, u)).toBe(true);
        const m2 = [...moves, u];
        if (!replay(m2).ending) expect(explainMistake(s.pos, u, await analyse(e, m2, false, 40), a).text).not.toMatch(/undefined|null/);
        moves.push(u);
      }
    }
  }, 60000);
});
