import { samples, type Sound } from '../core/sound';

let on = true, ctx: AudioContext | null = null, playing: AudioBufferSourceNode | null = null;
const buffers = new Map<Sound, AudioBuffer>();
export const setSound = (value: boolean) => { on = value; if (!on) playing?.stop(); };

export function play(kind: Sound) {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    let b = buffers.get(kind);
    if (!b) { const s = samples(kind, ctx.sampleRate); b = ctx.createBuffer(1, s.length, ctx.sampleRate); b.copyToChannel(s, 0); buffers.set(kind, b); }
    // Beim schnellen Durchblättern sollen sich Töne nicht stapeln
    playing?.stop();
    playing = ctx.createBufferSource(); playing.buffer = b; playing.connect(ctx.destination); playing.start();
  } catch { /* Ohne Tonausgabe bleibt das Spiel still, aber spielbar */ }
}
