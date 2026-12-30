import { afterAll, describe, expect, it } from 'vitest';
import { BOTS } from '../src/core/bots';
import { isLegal, replay } from '../src/core/rules';
import { Engine } from '../src/main/engine';
import { analyse, botMove } from '../src/main/play';

const e = new Engine('resources/engine/stockfish.exe', { Threads: 1, Hash: 32 });
afterAll(() => e.kill());
const g = (s: string) => s.split(' ');

describe('echtes Stockfish', () => {
  it('jeder Bot antwortet mit einem gültigen Zug', async () => {
    const m = g('e2e4 e7e5 g1f3');
    for (const b of BOTS) expect(isLegal(replay(m).pos, (await botMove(e, b.id, m, null))!), b.id).toBe(true);
  });
  it('findet das Matt und bewertet aus Sicht von Weiß', async () => {
    const a = await analyse(e, g('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6'), false);
    expect(a.best).toBe('h5f7'); expect(a.mate).toBe(1); expect(a.cp).toBeGreaterThan(9000);
    const b = await analyse(e, g('f2f3 e7e5 g2g4'), false);
    expect(b.best).toBe('d8h4'); expect(b.mate).toBe(-1);
  });
  it('erkennt die Drohung Schäfermatt', async () => {
    expect((await analyse(e, g('e2e4 e7e5 f1c4 b8c6 d1h5'), true)).threat).toBe('h5f7');
  });
  it('überlebt einen Absturz', async () => {
    const p = e.search({ position: 'startpos', go: 'movetime 1500' });
    setTimeout(() => (e as unknown as { proc: { kill(): void } }).proc.kill(), 300);
    expect((await p).best).toBeTruthy();
  });
});
