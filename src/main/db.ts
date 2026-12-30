import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Mistake } from '../core/mistakes';
import type { ReviewCard } from '../core/reviews';
import type { Analysis, GameRecord } from '../shared/types';

const SCHEMA = [`
CREATE TABLE games (
  id INTEGER PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  player_color TEXT NOT NULL CHECK (player_color IN ('white','black')),
  opponent_id TEXT NOT NULL,
  clock_seconds INTEGER,
  increment_seconds INTEGER NOT NULL DEFAULT 0,
  white_ms INTEGER,
  black_ms INTEGER,
  helps TEXT NOT NULL DEFAULT '[]',
  result TEXT,
  end_reason TEXT
);
CREATE TABLE moves (
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  ply INTEGER NOT NULL,
  uci TEXT NOT NULL,
  PRIMARY KEY (game_id, ply)
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`, `
CREATE TABLE evals (
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  ply INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (game_id, ply)
);
`, `
CREATE TABLE solved_puzzles (
  puzzle_id TEXT PRIMARY KEY,
  solved_at TEXT NOT NULL,
  clean INTEGER NOT NULL
);
`, `
CREATE TABLE learned_steps (
  step_id TEXT PRIMARY KEY,
  finished_at TEXT NOT NULL
);
`, `
CREATE TABLE reviews (
  puzzle_id TEXT PRIMARY KEY,
  stage INTEGER NOT NULL,
  due_on TEXT NOT NULL
);
INSERT INTO reviews SELECT puzzle_id, 0, date(solved_at, 'localtime', '+2 days') FROM solved_puzzles WHERE clean = 0;
`, `
ALTER TABLE games ADD COLUMN mined INTEGER NOT NULL DEFAULT 0;
UPDATE games SET mined = 1 WHERE result IS NOT NULL AND id NOT IN (SELECT id FROM games WHERE result IS NOT NULL ORDER BY id DESC LIMIT 5);
CREATE TABLE mistakes (
  id TEXT PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  data TEXT NOT NULL
);
`];

export class Store {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    const { user_version: v } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    // Vor jeder Schemaänderung eine Kopie anlegen
    if (v > 0 && v < SCHEMA.length && path !== ':memory:') {
      const copy = `${path}.v${v}.bak`;
      rmSync(copy, { force: true });
      this.db.prepare('VACUUM INTO ?').run(copy);
    }
    for (let i = v; i < SCHEMA.length; i++) this.tx(() => { this.db.exec(SCHEMA[i]); this.db.exec(`PRAGMA user_version = ${i + 1}`); });
  }
  private tx<T>(f: () => T): T {
    this.db.exec('BEGIN');
    try { const r = f(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  saveGame(g: GameRecord): number {
    return this.tx(() => {
      const r = this.db.prepare(`INSERT INTO games (id, started_at, finished_at, player_color, opponent_id, clock_seconds, increment_seconds, white_ms, black_ms, helps, result, end_reason)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET finished_at=excluded.finished_at, white_ms=excluded.white_ms, black_ms=excluded.black_ms, result=excluded.result, end_reason=excluded.end_reason`)
        .run(g.id, g.startedAt, g.finishedAt, g.playerColor, g.opponentId, g.clockSeconds, g.incrementSeconds, g.whiteMs, g.blackMs, JSON.stringify(g.helps), g.result, g.endReason);
      const id = g.id ?? Number(r.lastInsertRowid);
      this.db.prepare('DELETE FROM moves WHERE game_id = ?').run(id);
      // Andere Züge, andere Bewertungen
      this.db.prepare('DELETE FROM evals WHERE game_id = ?').run(id);
      const add = this.db.prepare('INSERT INTO moves (game_id, ply, uci) VALUES (?,?,?)');
      g.moves.forEach((m, i) => add.run(id, i + 1, m));
      return id;
    });
  }
  /** Beendete Partien, die noch nicht nach Fehlern durchsucht sind, die neueste zuerst. */
  unminedGames(): GameRecord[] { return this.listGames(20, 'WHERE result IS NOT NULL AND mined = 0'); }
  listGames(limit = 100, where = ''): GameRecord[] {
    const moves = this.db.prepare('SELECT uci FROM moves WHERE game_id = ? ORDER BY ply');
    return (this.db.prepare(`SELECT * FROM games ${where} ORDER BY id DESC LIMIT ?`).all(limit) as Record<string, never>[]).map(r => ({
      id: r.id, startedAt: r.started_at, finishedAt: r.finished_at, playerColor: r.player_color, opponentId: r.opponent_id,
      clockSeconds: r.clock_seconds, incrementSeconds: r.increment_seconds, whiteMs: r.white_ms, blackMs: r.black_ms,
      helps: JSON.parse(r.helps), result: r.result, endReason: r.end_reason,
      moves: (moves.all(r.id) as { uci: string }[]).map(m => m.uci),
    }));
  }
  evals(id: number): Record<number, Analysis> {
    return Object.fromEntries((this.db.prepare('SELECT ply, data FROM evals WHERE game_id = ?').all(id) as { ply: number; data: string }[]).map(r => [r.ply, JSON.parse(r.data)]));
  }
  saveEval(id: number, ply: number, a: Analysis) {
    this.db.prepare('INSERT OR REPLACE INTO evals VALUES (?,?,?)').run(id, ply, JSON.stringify(a));
  }
  /** Nur das erste Lösen zählt: `clean` heißt ohne Fehlversuch und ohne Hilfe. */
  solvePuzzle(id: string, clean: boolean) {
    this.db.prepare('INSERT OR IGNORE INTO solved_puzzles VALUES (?,?,?)').run(id, new Date().toISOString(), clean ? 1 : 0);
  }
  solvedPuzzles(): string[] {
    return (this.db.prepare('SELECT puzzle_id id FROM solved_puzzles').all() as { id: string }[]).map(r => r.id);
  }
  reviews(): [string, ReviewCard][] {
    return (this.db.prepare('SELECT puzzle_id id, stage, due_on due FROM reviews').all() as { id: string; stage: number; due: string }[]).map(r => [r.id, { stage: r.stage, due: r.due }]);
  }
  setReview(id: string, c: ReviewCard | null) {
    if (c) this.db.prepare('INSERT OR REPLACE INTO reviews VALUES (?,?,?)').run(id, c.stage, c.due);
    else for (const sql of ['DELETE FROM reviews WHERE puzzle_id = ?', 'DELETE FROM mistakes WHERE id = ?']) this.db.prepare(sql).run(id);
  }
  mistakes(): Mistake[] {
    return (this.db.prepare('SELECT data FROM mistakes').all() as { data: string }[]).map(r => JSON.parse(r.data));
  }
  /** Fehler, Termine und der Vermerk an der Partie gehören zusammen: alles oder nichts. */
  saveMistakes(gameId: number, list: [Mistake, ReviewCard][]) {
    this.tx(() => {
      for (const [m, c] of list) { this.db.prepare('INSERT OR REPLACE INTO mistakes VALUES (?,?,?)').run(m.id, gameId, JSON.stringify(m)); this.setReview(m.id, c); }
      this.db.prepare('UPDATE games SET mined = 1 WHERE id = ?').run(gameId);
    });
  }
  learnStep(id: string) { this.db.prepare('INSERT OR IGNORE INTO learned_steps VALUES (?,?)').run(id, new Date().toISOString()); }
  learnedSteps(): string[] {
    return (this.db.prepare('SELECT step_id id FROM learned_steps').all() as { id: string }[]).map(r => r.id);
  }
  settings(): Record<string, unknown> {
    return Object.fromEntries((this.db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]).map(r => [r.key, JSON.parse(r.value)]));
  }
  setSetting(key: string, value: unknown) {
    this.db.prepare('INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
  }
  close() { this.db.close(); }
}
