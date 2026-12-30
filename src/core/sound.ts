import { parseSquare } from 'chessops/util';
import { makeFen } from 'chessops/fen';
import type { Snapshot } from './rules';

/** Töne gehören zu Zügen, Effekte zu Ergebnissen. Beide lassen sich getrennt ausschalten. */
export type Sound = 'move' | 'capture' | 'check';
export type Effect = 'right' | 'wrong' | 'win' | 'lose' | 'draw';
export const isEffect = (k: Sound | Effect): k is Effect => k !== 'move' && k !== 'capture' && k !== 'check';

/** Welcher Ton passt? Nur wenn `next` genau einen Zug nach `prev` kommt. Zurück und Sprünge bleiben still. */
export function soundFor(prev: Snapshot, next: Snapshot): Sound | null {
  if (!next.lastMove || prev.fen === next.fen) return null;
  const from = parseSquare(next.lastMove[0])!, to = parseSquare(next.lastMove[1])!;
  const piece = prev.pos.board.get(from), landed = next.pos.board.get(to);
  if (!piece || !landed || piece.color !== prev.turn) return null;
  const p = prev.pos.clone();
  p.play({ from, to, promotion: piece.role === 'pawn' && landed.role !== 'pawn' ? landed.role : undefined });
  if (makeFen(p.toSetup()) !== next.fen) return null;
  return next.check ? 'check' : next.pos.board.occupied.size() < prev.pos.board.occupied.size() ? 'capture' : 'move';
}

/** Ton für einen eigenen Zug, noch bevor die Seite ihn zeigt. `fen` ist die Stellung danach. Umwandlungen warten auf die Wahl der Figur. */
export function soundOf(snap: Snapshot, a: string, b: string): { kind: Sound; fen: string } | null {
  const from = parseSquare(a)!, to = parseSquare(b)!, piece = snap.pos.board.get(from);
  if (!piece || (piece.role === 'pawn' && (b[1] === '1' || b[1] === '8'))) return null;
  const p = snap.pos.clone(), count = p.board.occupied.size();
  p.play({ from, to });
  return { kind: p.isCheck() ? 'check' : p.board.occupied.size() < count ? 'capture' : 'move', fen: makeFen(p.toSetup()) };
}

/** Regler 0 bis 100 in Verstärkung. Das Quadrat klingt für das Ohr gleichmäßig. */
export const gainFor = (volume: number) => (Math.min(100, Math.max(0, volume)) / 100) ** 2;

/** Dauer in Sekunden */
export const LENGTH: Record<Sound | Effect, number> = { move: 0.12, capture: 0.2, check: 0.45, right: 0.5, wrong: 0.35, win: 1, lose: 0.9, draw: 0.7 };

/** Berechnet den Ton selbst, damit keine Klangdateien nötig sind. */
export function samples(kind: Sound | Effect, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(LENGTH[kind] * rate));
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
  // Holzklopfen: kurzes Knacken und ein paar schnell verklingende Töne
  const knock = (at: number, pitch: number, volume: number) => {
    for (let i = Math.round(at * rate), t = 0; i < out.length; i++, t += 1 / rate)
      out[i] += volume * (0.6 * Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 45) + 0.25 * Math.sin(2 * Math.PI * pitch * 2.7 * t) * Math.exp(-t * 80) + 0.25 * noise() * Math.exp(-t * 400));
  };
  const bell = (at: number, pitch: number, volume: number) => {
    for (let i = Math.round(at * rate), t = 0; i < out.length; i++, t += 1 / rate)
      out[i] += volume * Math.min(1, t * 200) * Math.exp(-t * 11) * (Math.sin(2 * Math.PI * pitch * t) + 0.25 * Math.sin(4 * Math.PI * pitch * t));
  };
  if (kind === 'move') knock(0, 230, 0.6);
  if (kind === 'capture') { knock(0, 170, 0.75); knock(0.045, 330, 0.4); } // Der kräftige Schlag zuerst, sonst wirkt der Ton verspätet
  if (kind === 'check') { knock(0, 230, 0.45); bell(0.03, 587, 0.2); bell(0.12, 880, 0.2); }
  const melody = (gap: number, volume: number, ...pitches: number[]) => pitches.forEach((p, i) => bell(i * gap, p, volume));
  if (kind === 'right') melody(0.09, 0.24, 659, 988);
  if (kind === 'wrong') melody(0.1, 0.32, 233, 185);
  if (kind === 'win') melody(0.13, 0.22, 523, 659, 784, 1047);
  if (kind === 'lose') melody(0.18, 0.28, 392, 330, 262);
  if (kind === 'draw') melody(0.16, 0.24, 440, 440);
  // Weich ausblenden, sonst knackt es am Ende
  const fade = Math.round(0.02 * rate);
  for (let k = 0; k < fade; k++) out[out.length - 1 - k] *= k / fade;
  return out;
}
