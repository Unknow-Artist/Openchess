import { parseSquare } from 'chessops/util';
import { makeFen } from 'chessops/fen';
import type { Snapshot } from './rules';

export type Sound = 'move' | 'capture' | 'check';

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

/** Dauer in Sekunden */
export const LENGTH: Record<Sound, number> = { move: 0.12, capture: 0.2, check: 0.45 };

/** Berechnet den Ton selbst, damit keine Klangdateien nötig sind. */
export function samples(kind: Sound, rate: number): Float32Array<ArrayBuffer> {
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
  if (kind === 'capture') { knock(0, 330, 0.55); knock(0.055, 150, 0.75); }
  if (kind === 'check') { knock(0, 230, 0.45); bell(0.03, 587, 0.2); bell(0.12, 880, 0.2); }
  // Weich ausblenden, sonst knackt es am Ende
  const fade = Math.round(0.02 * rate);
  for (let k = 0; k < fade; k++) out[out.length - 1 - k] *= k / fade;
  return out;
}
