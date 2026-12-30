import { PIECES, type Piece } from '../core/music';

const RATE = 24000, hz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

/** Eine angeschlagene Saite. Hohe Obertöne verklingen schneller, das macht den Klang weich. */
function string(pitch: number): Float32Array {
  // Tiefe Saiten klingen länger nach
  const f = hz(pitch), decay = 1.5 * 2 ** ((60 - pitch) / 24), out = new Float32Array(Math.round(Math.min(7, 5 * decay) * RATE)), attack = 0.012 * RATE;
  [1, 0.42, 0.18, 0.08, 0.03].forEach((part, k) => {
    const w = (2 * Math.PI * f * (k + 1)) / RATE;
    if (w > 2.8) return;
    // Sinus durch Weiterdrehen statt durch Math.sin, das ist viel schneller
    const fade = Math.exp(-(1 + 0.7 * k) / (decay * RATE)), re = Math.cos(w) * fade, im = Math.sin(w) * fade;
    let x = part, y = 0;
    for (let n = 0; n < out.length; n++) { out[n] += y * Math.min(1, n / attack); const z = x * re - y * im; y = x * im + y * re; x = z; }
  });
  return out;
}
const pause = () => new Promise(r => setTimeout(r));

/** Spielt ein Stück als weiches Klavier in einen Puffer, in kleinen Häppchen, damit die App nicht stockt. */
async function record({ notes, length }: Piece): Promise<AudioBuffer> {
  const size = Math.ceil(length * RATE), left = new Float32Array(size), right = new Float32Array(size), strings = new Map<number, Float32Array>();
  const release = Math.exp(-1 / (0.18 * RATE));
  let t0 = performance.now();
  for (const n of notes) {
    if (performance.now() - t0 > 8) { await pause(); t0 = performance.now(); }
    let s = strings.get(n.pitch);
    if (!s) strings.set(n.pitch, (s = string(n.pitch)));
    // Tiefe Töne links, hohe rechts, wie vor den Tasten
    const pan = Math.max(-0.35, Math.min(0.35, (n.pitch - 60) / 60)), l = n.force * (1 - pan), r = n.force * (1 + pan);
    const from = Math.round(n.at * RATE), hold = n.length * RATE, end = Math.min(s.length, Math.round(hold + 1.4 * RATE), size - from);
    let g = 1;
    for (let k = 0; k < end; k++) { if (k > hold) g *= release; const v = s[k] * g; left[from + k] += v * l; right[from + k] += v * r; }
  }
  // Etwas Raumklang. Das rechnet der Browser neben der App her.
  const c = new OfflineAudioContext(2, size, RATE), dry = c.createBuffer(2, size, RATE), hall = c.createBuffer(2, RATE * 2, RATE);
  dry.copyToChannel(left, 0); dry.copyToChannel(right, 1);
  for (let ch = 0; ch < 2; ch++) { const d = hall.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-3.2 * i) / RATE); }
  const node = c.createBufferSource(), room = c.createConvolver(), wet = c.createGain();
  node.buffer = dry; room.buffer = hall; wet.gain.value = 0.4;
  node.connect(c.destination); node.connect(room); room.connect(wet); wet.connect(c.destination); node.start();
  const b = await c.startRendering();
  // Immer gleich leise, damit Züge und Effekte darüber klar bleiben
  let top = 0;
  for (let ch = 0; ch < 2; ch++) for (const x of b.getChannelData(ch)) if (Math.abs(x) > top) top = Math.abs(x);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= 0.4 / top; await pause(); }
  return b;
}

let next = Math.floor(Math.random() * PIECES.length), ready: AudioBuffer | null = null, run = 0;
let now: { node: AudioBufferSourceNode; gain: GainNode } | null = null;

/** Spielt die Stücke reihum, bis stopMusic kommt. */
export async function startMusic(ctx: AudioContext, out: AudioNode) {
  const id = ++run;
  const b = (ready ??= await record(PIECES[next % PIECES.length]()));
  if (id !== run) return;
  const node = ctx.createBufferSource(), gain = ctx.createGain();
  node.buffer = b; node.connect(gain); gain.connect(out);
  gain.gain.setValueAtTime(0, ctx.currentTime); gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.5);
  node.onended = () => { if (id !== run) return; now = null; ready = null; next++; void startMusic(ctx, out).catch(() => {}); };
  node.start(); now = { node, gain };
}
export function stopMusic() {
  run++;
  if (!now) return;
  const { node, gain } = now, t = gain.context.currentTime; now = null;
  gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(0, t, 0.12); node.stop(t + 0.6);
}
