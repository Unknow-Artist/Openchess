import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { parseInfo, type Line } from '../core/uci';

export interface SearchRequest { position: string; go: string; options?: Record<string, string | number | boolean> }
export interface SearchResult { best: string | null; lines: Line[] }

/** Ein Stockfish-Prozess. Suchen laufen streng nacheinander, Antworten können sich so nie vermischen. */
export class Engine {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private listener: ((line: string) => void) | null = null;
  private fail: ((e: Error) => void) | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  private current = new Map<string, string>();
  private searching = false;

  constructor(private path: string, private base: Record<string, string | number>) {}

  private send(cmd: string) { this.proc?.stdin.write(cmd + '\n'); }

  private waitFor(done: (line: string) => boolean, ms: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const end = () => { clearTimeout(timer); this.listener = this.fail = null; };
      const timer = setTimeout(() => { end(); this.kill(); reject(new Error('Stockfish antwortet nicht')); }, ms);
      this.listener = l => { if (done(l)) { end(); resolve(); } };
      this.fail = e => { end(); reject(e); };
    });
  }

  private async ensure() {
    if (this.proc) return;
    const p = spawn(this.path, [], { windowsHide: true });
    this.proc = p;
    this.current.clear();
    const gone = (e: Error) => { if (this.proc === p) { this.proc = null; this.fail?.(e); } };
    p.on('error', gone);
    p.on('exit', code => gone(new Error(`Stockfish wurde beendet (${code})`)));
    p.stdin.on('error', () => {});
    createInterface({ input: p.stdout }).on('line', l => this.listener?.(l));
    const ok = this.waitFor(l => l === 'uciok', 15000);
    this.send('uci');
    await ok;
    await this.configure(this.base);
  }

  private async configure(options: Record<string, string | number | boolean>) {
    let changed = false;
    for (const [k, v] of Object.entries(options)) {
      if (this.current.get(k) === String(v)) continue;
      this.send(`setoption name ${k} value ${v}`);
      this.current.set(k, String(v));
      changed = true;
    }
    if (!changed) return;
    const ok = this.waitFor(l => l === 'readyok', 15000);
    this.send('isready');
    await ok;
  }

  private async run(req: SearchRequest): Promise<SearchResult> {
    await this.ensure();
    await this.configure(req.options ?? {});
    const lines = new Map<number, Line>();
    let best: string | null = null;
    const done = this.waitFor(l => {
      const info = parseInfo(l);
      if (info) lines.set(info.rank, info);
      if (!l.startsWith('bestmove')) return false;
      const m = l.split(/\s+/)[1];
      best = m === '(none)' ? null : m;
      return true;
    }, 30000);
    this.send(`position ${req.position}`);
    this.send(`go ${req.go}`);
    this.searching = true;
    try { await done; } finally { this.searching = false; }
    return { best, lines: [...lines.values()].sort((a, b) => a.rank - b.rank) };
  }

  search(req: SearchRequest): Promise<SearchResult> {
    // Nach einem Absturz einmal mit frischem Prozess wiederholen
    const job = this.tail.then(() => this.run(req).catch(() => this.run(req)));
    this.tail = job.catch(() => {});
    return job;
  }

  stop() { if (this.searching) this.send('stop'); }
  kill() { const p = this.proc; this.proc = null; p?.kill(); }
}
