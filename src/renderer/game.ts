import { create } from 'zustand';
import { botById, isCoach, type Strength } from '../core/bots';
import { explainMistake, isBlunder, needsSecondLook, type Advice } from '../core/coach';
import { endedEval } from '../core/review';
import { isLegal, replay, standardUci, timeoutEnding, type Ending, type Snapshot } from '../core/rules';
import { judge, type Verdict } from '../core/uci';
import type { Analysis, Color, GameRecord, HelpKey } from '../shared/types';
import { play } from './sound';

export interface GameOptions { opponentId: string; coach: boolean; strength: Strength; color: Color | 'random'; time: string; helps: HelpKey[] }

interface State {
  game: GameRecord | null;
  snap: Snapshot;
  thinking: boolean;
  chat: string;
  error: string | null;
  /** Bewertung je Anzahl gespielter Züge */
  evals: Record<number, Analysis>;
  verdicts: Record<number, Verdict>;
  hintLevel: 0 | 1 | 2;
  /** Der Coach hält das Spiel an und bietet eine zweite Chance */
  chance: Advice | null;
  /** Der Coach rechnet vor einer Warnung genauer nach */
  checking: boolean;
  /** Zeitpunkt, seit dem die laufende Uhr tickt */
  since: number | null;
  start(o: GameOptions): void;
  resume(g: GameRecord): void;
  move(uci: string): void;
  undo(): void;
  resign(): void;
  hint(): void;
  retry(): void;
  playAnyway(): void;
  leave(): void;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
// Jede Änderung am Partieverlauf macht laufende Antworten von Stockfish ungültig
let token = 0;
let saving: Promise<unknown> = Promise.resolve();

export const timeLeft = (s: Pick<State, 'game' | 'snap' | 'since'>, c: Color): number | null => {
  const ms = c === 'white' ? s.game?.whiteMs : s.game?.blackMs;
  if (ms == null) return null;
  return Math.max(0, s.since !== null && s.snap.turn === c ? ms - (performance.now() - s.since) : ms);
};
/** Jede Stellung einer Partie wird nur einmal berechnet, auch wenn mehrere darauf warten. */
const cache = new Map<string, Promise<Analysis>>();
function evalAt(g: GameRecord, moves: string[]): Promise<Analysis> {
  const key = moves.join(' ');
  let p = cache.get(key);
  if (!p) {
    const snap = replay(moves), mine = snap.turn === g.playerColor;
    p = snap.ending ? Promise.resolve(endedEval(snap.ending))
      : window.api.analyse(moves, mine && (g.helps.includes('threat') || isCoach(g.opponentId)));
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}
const needsAnalysis = (h: HelpKey[]) => h.some(x => x === 'eval' || x === 'best' || x === 'threat' || x === 'feedback' || x === 'hints');

export const useGame = create<State>((set, get) => {
  const save = () => {
    // Nacheinander speichern: Erst danach kennt eine neue Partie ihre Nummer
    saving = saving.then(async () => {
      const g = get().game;
      if (!g || !g.moves.length) return;
      const id = await window.api.saveGame(g);
      if (get().game?.startedAt === g.startedAt && g.id === null) set({ game: { ...get().game!, id } });
    }).catch(() => set({ error: 'Die Partie konnte nicht gespeichert werden.' }));
  };

  const finish = (e: Ending) => {
    token++;
    void window.api.cancelBot();
    const s = get(), g = s.game!;
    const won = e.result === '1/2-1/2' ? null : (e.result === '1-0') === (g.playerColor === 'white');
    play(won === null ? 'draw' : won ? 'win' : 'lose');
    set({
      game: { ...g, whiteMs: timeLeft(s, 'white'), blackMs: timeLeft(s, 'black'), result: e.result, endReason: e.reason, finishedAt: new Date().toISOString() },
      thinking: false, since: null, hintLevel: 0, chance: null,
      chat: won === null ? 'Remis! Das nehme ich.' : won ? pick(['Gut gespielt! Revanche?', 'Autsch. Das war stark von dir.']) : pick(['Gute Partie! Noch eine?', 'Knapp war es. Versuch es noch mal!']),
    });
    save();
  };

  const evaluate = async () => {
    const { game, snap } = get(), t = token, n = game!.moves.length;
    if (!needsAnalysis(game!.helps) || snap.ending || get().evals[n]) return;
    try {
      const a = await evalAt(game!, game!.moves);
      // Auch verspätete Ergebnisse gelten noch, solange die Züge dieselben sind
      const now = get().game;
      if (!now || now.startedAt !== game!.startedAt || game!.moves.some((m, i) => now.moves[i] !== m)) return;
      const evals = { ...get().evals, [n]: a }, verdicts = { ...get().verdicts };
      for (const k of [n, n + 1]) if (evals[k - 1] && evals[k]) verdicts[k] = evals[k - 1].best === now.moves[k - 1] ? 'gut' : judge(evals[k - 1].cp, evals[k].cp, k % 2 === 1);
      set({ evals, verdicts });
    } catch { if (t === token) set({ error: 'Stockfish antwortet nicht. Die Hilfen fehlen gerade.' }); }
  };

  const apply = (uci: string, hold = false) => {
    const s = get(), g = s.game!, mover = s.snap.turn, moves = [...g.moves, uci], snap = replay(moves);
    const left = (c: Color) => { const l = timeLeft(s, c); return l === null ? null : l + (c === mover ? g.incrementSeconds * 1000 : 0); };
    token++;
    set({ game: { ...g, moves, whiteMs: left('white'), blackMs: left('black') }, snap, since: g.clockSeconds === null ? null : performance.now(), hintLevel: 0, chance: null, error: null });
    if (snap.ending) { if (!hold) finish(snap.ending); } else { save(); void evaluate(); }
  };

  const botTurn = async () => {
    const { game, snap } = get();
    if (!game || game.result || snap.turn === game.playerColor) return;
    const t = ++token, began = performance.now();
    set({ thinking: true, error: null });
    try {
      const left = timeLeft(get(), snap.turn);
      const uci = await window.api.botMove(game.opponentId, game.moves, left);
      // Etwas Bedenkzeit wirkt natürlicher, bei wenig Zeit entfällt sie
      const pause = left !== null && left < 20000 ? 0 : 450 + Math.random() * 500;
      await sleep(Math.max(0, pause - (performance.now() - began)));
      if (t !== token) return;
      if (!uci) throw new Error('kein Zug');
      const before = get().snap;
      set({ thinking: false });
      apply(uci);
      const now = get();
      if (!now.game!.result) {
        const san = now.snap.sans.at(-1)!;
        if (now.snap.check) set({ chat: pick(['Schach!', 'Schach. Wohin mit dem König?']) });
        else if (san.includes('x') && Math.random() < 0.5) set({ chat: pick(['Die nehme ich mal mit.', 'Danke, sehr freundlich!', 'Hm, lecker.']) });
        else if (before.check) set({ chat: pick(['Puh, gerade noch entwischt.', 'Mein König geht gern spazieren.']) });
      }
    } catch {
      if (t === token) set({ thinking: false, since: null, error: 'Stockfish antwortet nicht.' });
    }
  };

  /** Coach: Erst deinen Zug prüfen, dann antworten. */
  const coachTurn = async () => {
    const { game: g, snap } = get();
    if (!g || g.result || snap.turn === g.playerColor) return;
    if (!g.moves.length) return botTurn();
    if (snap.ending && snap.ending.result !== '1/2-1/2') return finish(snap.ending);
    const t = ++token, prior = g.moves.slice(0, -1), played = g.moves.at(-1)!;
    set({ thinking: true, checking: false, error: null });
    try {
      let [before, now] = await Promise.all([evalAt(g, prior), evalAt(g, g.moves)]);
      if (t !== token) return;
      const white = g.playerColor === 'white';
      if (needsSecondLook(played, before, now, white, snap.ending)) {
        set({ checking: true });
        // Beide Stellungen gleich lang rechnen, sonst hinkt der Vergleich. Die Drohung bleibt für den Tipp erhalten.
        const deep = async (moves: string[], old: Analysis) => { const a = await window.api.analyse(moves, false, true); return { ...a, threat: old.threat, threatPv: old.threatPv }; };
        const b = await deep(prior, before);
        if (t !== token) return;
        const a = snap.ending ? now : await deep(g.moves, now);
        if (t !== token) return;
        before = b; now = a;
        cache.set(prior.join(' '), Promise.resolve(b)); cache.set(g.moves.join(' '), Promise.resolve(a));
        const n = g.moves.length;
        set({ checking: false, evals: { ...get().evals, [n - 1]: b, [n]: a }, verdicts: { ...get().verdicts, [n]: b.best === played ? 'gut' : judge(b.cp, a.cp, white) } });
      }
      if (isBlunder(played, before, now, white, snap.ending)) return set({ thinking: false, chance: explainMistake(replay(prior).pos, played, now, before) });
      proceed();
    } catch { if (t === token) set({ thinking: false, checking: false, error: 'Stockfish antwortet nicht.' }); }
  };
  const proceed = () => { const { snap } = get(); if (snap.ending) finish(snap.ending); else void botTurn(); };
  const reply = () => { const g = get().game; void (g && isCoach(g.opponentId) ? coachTurn() : botTurn()); };

  const open = (game: GameRecord, chat: string) => {
    token++;
    void window.api.cancelBot();
    cache.clear();
    set({ game, snap: replay(game.moves), thinking: false, checking: false, chat, chance: null, error: null, evals: {}, verdicts: {}, hintLevel: 0, since: game.clockSeconds === null ? null : performance.now() });
    void evaluate();
    reply();
  };

  // Uhr überwachen
  setInterval(() => {
    const s = get();
    if (!s.game || s.game.result || s.since === null) return;
    if (timeLeft(s, s.snap.turn) === 0) finish(timeoutEnding(s.snap.pos, s.snap.turn));
  }, 100);

  return {
    game: null, snap: replay([]), thinking: false, chat: '', error: null, evals: {}, verdicts: {}, hintLevel: 0, chance: null, checking: false, since: null,
    start(o) {
      const coach = isCoach(o.opponentId);
      const [min, inc] = o.time.split('+').map(Number), clock = min && !coach ? min * 60 : null;
      const color: Color = o.color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : o.color;
      open({
        id: null, startedAt: new Date().toISOString(), finishedAt: null, playerColor: color, opponentId: o.opponentId,
        clockSeconds: clock, incrementSeconds: inc || 0, whiteMs: clock && clock * 1000, blackMs: clock && clock * 1000,
        helps: coach ? ['hints', 'undo', 'feedback'] : o.helps, result: null, endReason: null, moves: [],
      }, botById(o.opponentId).hello);
    },
    resume(g) { open(g, 'Da bist du ja wieder. Weiter geht es!'); },
    move(raw) {
      const { game, snap } = get();
      if (!game || game.result || snap.turn !== game.playerColor) return;
      const uci = standardUci(snap.pos, raw);
      if (!isLegal(snap.pos, uci)) return;
      const coach = isCoach(game.opponentId);
      apply(uci, coach);
      if (coach) void coachTurn(); else void botTurn();
    },
    undo() {
      const s = get(), g = s.game;
      if (!g || g.result || !g.helps.includes('undo')) return;
      // Zurück bis zur letzten Stellung, in der du am Zug warst
      const n = g.moves.length - (s.snap.turn === g.playerColor ? 2 : 1);
      if (n < 0) return;
      const white = timeLeft(s, 'white'), black = timeLeft(s, 'black');
      token++;
      void window.api.cancelBot();
      const keep = <T,>(r: Record<number, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => +k <= n)) as Record<number, T>;
      const moves = g.moves.slice(0, n);
      set({ game: { ...g, moves, whiteMs: white, blackMs: black }, snap: replay(moves), thinking: false, checking: false, evals: keep(s.evals), verdicts: keep(s.verdicts), hintLevel: 0, chance: null, error: null, since: g.clockSeconds === null ? null : performance.now(), chat: 'Na gut, noch mal.' });
      save();
      void evaluate();
      reply();
    },
    resign() {
      const g = get().game;
      if (g && !g.result) finish({ result: g.playerColor === 'white' ? '0-1' : '1-0', reason: 'Aufgabe' });
    },
    hint() { set({ hintLevel: Math.min(2, get().hintLevel + 1) as 1 | 2 }); },
    retry() { const g = get().game; if (g) { if (g.clockSeconds !== null) set({ since: performance.now() }); set({ error: null }); void evaluate(); if (!get().chance) reply(); } },
    playAnyway() { if (get().chance) { set({ chance: null }); proceed(); } },
    leave() {
      const s = get();
      if (!s.game) return;
      token++;
      void window.api.cancelBot();
      if (!s.game.result) { set({ game: { ...s.game, whiteMs: timeLeft(s, 'white'), blackMs: timeLeft(s, 'black') }, since: null, thinking: false }); save(); }
    },
  };
});

export const gamesSaved = () => saving;
