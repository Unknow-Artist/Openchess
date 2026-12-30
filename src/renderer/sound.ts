import { gainFor, isEffect, samples, type Effect, type Sound } from '../core/sound';
import { startMusic, stopMusic } from './music';

let level = 1, ctx: AudioContext | null = null, out: GainNode | null = null;
// Züge und Effekte laufen getrennt, damit „Gelöst“ den letzten Zug nicht abschneidet
const on = { sound: true, effects: true, music: false }, playing: { sound?: AudioBufferSourceNode; effects?: AudioBufferSourceNode } = {};
const buffers = new Map<Sound | Effect, AudioBuffer>();

function connect(): [AudioContext, GainNode] {
  if (!ctx || !out) {
    const c = (ctx = new AudioContext());
    // Kopfhörer abgezogen oder Tongerät weg: neu verbinden, beim nächsten Ton oder für die Musik nach kurzer Pause
    c.addEventListener('error', () => {
      if (ctx === c) { ctx = out = null; buffers.clear(); stopMusic(); setTimeout(() => { if (on.music) music(); }, 10000); }
      void c.close().catch(() => {});
    });
    out = c.createGain(); out.gain.value = level; out.connect(c.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return [ctx, out];
}
const music = () => { try { void startMusic(...connect()).catch(() => {}); } catch { /* Ohne Tonausgabe keine Musik */ } };

export function setSound(group: keyof typeof on, value: boolean) {
  const old = on[group]; on[group] = value;
  if (group !== 'music') { if (!value) playing[group]?.stop(); } else if (value && !old) music(); else if (!value) stopMusic();
}
export const setVolume = (volume: number) => { level = gainFor(volume); if (out) out.gain.value = level; };

export function play(kind: Sound | Effect) {
  const group = isEffect(kind) ? 'effects' : 'sound';
  if (!on[group] || !level) return;
  try {
    const [c, master] = connect();
    let b = buffers.get(kind);
    if (!b) { const s = samples(kind, c.sampleRate); b = c.createBuffer(1, s.length, c.sampleRate); b.copyToChannel(s, 0); buffers.set(kind, b); }
    // Beim schnellen Durchblättern sollen sich Töne nicht stapeln
    playing[group]?.stop();
    const s = (playing[group] = c.createBufferSource());
    s.buffer = b; s.connect(master); s.start(group === 'effects' ? c.currentTime + 0.16 : 0);
  } catch { /* Ohne Tonausgabe bleibt das Spiel still, aber spielbar */ }
}
