/** Eine Note: Beginn und Dauer in Sekunden, Tonhöhe als MIDI-Zahl, Stärke 0 bis 1 */
export interface Note { at: number; length: number; pitch: number; force: number }
export interface Piece { title: string; notes: Note[]; /** Dauer mit Ausklang */ length: number }

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'C#4' wird 61, 'Bb3' wird 58 */
export const midi = (n: string) => { const m = /^([A-G])([#b]?)(\d)$/.exec(n)!; return NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };
const line = (s: string) => s.split(' ').map(midi);

/** Johann Sebastian Bach, Präludium C-Dur, BWV 846 (1722), gemeinfrei. Je Takt fünf Töne, gespielt als 1 2 3 4 5 3 4 5. */
const BARS = `C4 E4 G4 C5 E5|C4 D4 A4 D5 F5|B3 D4 G4 D5 F5|C4 E4 G4 C5 E5|C4 E4 A4 E5 A5|C4 D4 F#4 A4 D5|B3 D4 G4 D5 G5|B3 C4 E4 G4 C5|A3 C4 E4 G4 C5|D3 A3 D4 F#4 C5|G3 B3 D4 G4 B4|G3 Bb3 E4 G4 C#5|F3 A3 D4 A4 D5|F3 Ab3 D4 F4 B4|E3 G3 C4 G4 C5|E3 F3 A3 C4 F4|D3 F3 A3 C4 F4|G2 D3 G3 B3 F4|C3 E3 G3 C4 E4|C3 G3 Bb3 C4 E4|F2 F3 A3 C4 E4|F#2 C3 A3 C4 Eb4|Ab2 F3 B3 C4 D4|G2 F3 G3 B3 D4|G2 E3 G3 C4 E4|G2 D3 G3 C4 F4|G2 D3 G3 B3 F4|G2 Eb3 A3 C4 F#4|G2 E3 G3 C4 G4|G2 D3 G3 C4 F4|G2 D3 G3 B3 F4|C2 C3 G3 Bb3 E4`.split('|').map(line);
const ENDING = ['C2 C3 F3 A3 C4 F4 C4 A3 C4 A3 F3 A3 F3 D3 F3 D3', 'C2 B2 G4 B4 D5 F5 D5 B4 D5 B4 G4 B4 D4 F4 E4 D4'].map(line);

function prelude(): Piece {
  const step = 60 / 62 / 4, notes: Note[] = [];
  const bar = (n: number, tones: number[], half: number) => tones.forEach((pitch, k) => {
    // Die zwei unteren Töne bleiben liegen, die oberen perlen darüber
    const i = k % half, low = i < 2;
    notes.push({ at: (n * 16 + k) * step, length: low ? (half - i) * step : 3 * step, pitch, force: (low ? 0.62 : 0.42) + (i === 4 ? 0.06 : 0) });
  });
  BARS.forEach((b, n) => { const h = [0, 1, 2, 3, 4, 2, 3, 4].map(i => b[i]); bar(n, [...h, ...h], 8); });
  ENDING.forEach((b, i) => bar(32 + i, b, 16));
  // Schlussakkord, sanft gebrochen
  line('C2 C3 E4 G4 C5').forEach((pitch, k) => notes.push({ at: 34 * 16 * step + k * 0.09, length: 5, pitch, force: 0.45 }));
  return { title: 'Präludium in C-Dur', notes, length: 34 * 16 * step + 9 };
}

/** Eigenes Stück für Openchess: langsame Akkorde, darüber eine sparsame Melodie. */
function evening(): Piece {
  const beat = 60 / 58, notes: Note[] = [];
  const chords = ['A2 E3 C4 G4', 'F2 C3 A3 E4', 'C3 G3 E4 B4', 'G2 D3 B3 A4', 'D3 A3 F4 C5', 'A2 E3 C4 G4', 'F2 C3 A3 G4', 'G2 D3 B3 D4'].map(line);
  const tunes = ['0:E5 3:D5|0:C5|1:G4 2:B4 3:C5|0:D5|0:F5 2:E5|0:C5 3:B4|0:A4 2:C5|0:B4', '0:A5 2:G5|0:E5 3:D5|0:E5|1:D5 2:B4|0:A4 1:C5 2:F5|0:E5|0:C5 2:A4|0:D5 2:B4', '0:C5|2:E5|0:G5 2:E5|0:D5|0:F5 3:E5|0:C5|0:A4|1:B4 2:D5'].map(t => t.split('|').map(b => b.split(' ').map(x => x.split(':'))));
  const plan = [null, tunes[0], tunes[1], tunes[2], null];
  plan.forEach((tune, part) => chords.forEach((c, i) => {
    const start = (part * 8 + i) * 4 * beat;
    [...c, c[2], c[3]].forEach((pitch, k) => notes.push({ at: start + [0, 0.5, 1, 1.5, 2.5, 3][k] * beat, length: (k < 2 ? 3.4 : 1.6) * beat, pitch, force: k ? 0.32 : 0.5 }));
    tune?.[i].forEach(([b, n]) => notes.push({ at: start + +b * beat + 0.02, length: 1.8 * beat, pitch: midi(n), force: 0.55 }));
  }));
  line('A2 E3 C4 E4 A4').forEach((pitch, k) => notes.push({ at: 160 * beat + k * 0.12, length: 5, pitch, force: 0.4 }));
  return { title: 'Abendruhe', notes, length: 160 * beat + 9 };
}

/** Liest Takte wie 'D5:2 G4 A4 | r:4'. Ohne Zahl dauert ein Ton 1, r ist eine Pause. Jeder Takt muss `size` lang sein. */
function read(notes: Note[], text: string, size: number, unit: number, start: number, force: number, hold = 1) {
  text.split('|').forEach((bar, n) => {
    let at = 0;
    for (const token of bar.trim().split(/\s+/)) {
      const [name, long] = token.split(':'), d = +(long ?? 1);
      if (name !== 'r') notes.push({ at: start + (n * size + at) * unit, length: d * unit * hold, pitch: midi(name), force: at ? force : force + 0.06 });
      at += d;
    }
    if (Math.abs(at - size) > 1e-9) throw new Error(`Takt ${n + 1} ist ${at} statt ${size} lang: ${bar}`);
  });
  return start + text.split('|').length * size * unit;
}
const close = (notes: Note[], at: number, chord: string) => { line(chord).forEach((pitch, k) => notes.push({ at: at + k * 0.08, length: 4, pitch, force: 0.42 })); return at + 8; };

/** Christian Petzold, Menuett G-Dur aus dem Notenbüchlein für Anna Magdalena Bach (1725), gemeinfrei. In Achteln. */
function minuet(): Piece {
  const right = [
    'D5:2 G4 A4 B4 C5|D5:2 G4:2 G4:2|E5:2 C5 D5 E5 F#5|G5:2 G4:2 G4:2|C5:2 D5 C5 B4 A4|B4:2 C5 B4 A4 G4|F#4:2 G4 A4 B4 G4|A4:6|D5:2 G4 A4 B4 C5|D5:2 G4:2 G4:2|E5:2 C5 D5 E5 F#5|G5:2 G4:2 G4:2|C5:2 D5 C5 B4 A4|B4:2 C5 B4 A4 G4|A4:2 B4 A4 G4 F#4|G4:6',
    'B5:2 G5 A5 B5 G5|A5:2 D5 E5 F#5 D5|G5:2 E5 F#5 G5 D5|C#5:2 B4 C#5 A4:2|A4 B4 C#5 D5 E5 F#5|G5:2 F#5:2 E5:2|F#5:2 A4:2 C#5:2|D5:6|D5:2 G4 F#4 G4:2|E5:2 G4 F#4 G4:2|D5:2 C5:2 B4:2|A4 G4 F#4 G4 A4:2|D4 E4 F#4 G4 A4 B4|C5:2 B4:2 A4:2|B4 D5 G4:2 F#4:2|G4:6',
  ], left = [
    'G3:4 A3:2|B3:6|C4:6|B3:6|A3:6|G3:6|D4:2 B3:2 G3:2|D4:2 D3 C4 B3 A3|B3:4 A3:2|G3:2 B3:2 G3:2|C4:6|B3:2 C4 B3 A3 G3|A3:4 F#3:2|G3:4 B3:2|C4:2 D4:2 D3:2|G3:4 G2:2',
    'G3:6|F#3:6|E3:2 G3:2 E3:2|A3:4 A2:2|A3:6|B3:2 D4:2 C#4:2|D4:2 F#3:2 A3:2|D4:2 D3:2 C4:2|B3:6|C4:6|B3:2 A3:2 G3:2|D4:4 r:2|D3:4 F#3:2|E3:2 G3:2 F#3:2|G3:2 B2:2 D3:2|G3:2 D3:2 G2:2',
  ];
  const notes: Note[] = [], unit = 60 / 92 / 2;
  let at = 0;
  // Beide Teile werden wiederholt, beim zweiten Mal leiser
  for (const k of [0, 1]) for (const soft of [0, 0.1]) { read(notes, left[k], 6, unit, at, 0.36 - soft, 0.95); at = read(notes, right[k], 6, unit, at, 0.5 - soft, 0.95); }
  return { title: 'Menuett in G-Dur', notes, length: close(notes, at, 'G2 D3 B3 G4') };
}

/** Johann Pachelbel, Kanon in D-Dur (um 1690), gemeinfrei. Für Klavier vereinfacht, in Vierteln. */
function canon(): Piece {
  const notes: Note[] = [], unit = 60 / 66, roots = [['D3', 4], ['A2', 4], ['B2', 3], ['F#2', 3], ['G2', 4], ['D3', 4], ['G2', 4], ['A2', 4]] as const;
  const high = 'F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2', low = 'D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 E4:2';
  const walk = 'D4 F#4 A4 G4 F#4 D4 F#4 E4 D4 B3 D4 A4 G4 B4 A4 G4', leap = 'F#4 D4 E4 C#5 D5 F#5 A5 A4 B4 G4 A4 F#4 D4 D5 D5 C#5';
  const rounds: string[][] = [[], [high], [high, low], [walk], [leap], [high, walk], [high, low]];
  rounds.forEach((voices, r) => {
    const start = r * 16 * unit;
    roots.forEach(([name, third], i) => [0, 7, 12, 12 + third].forEach((up, k) => notes.push({ at: start + (i * 2 + k / 2) * unit, length: (2 - k / 2) * unit, pitch: midi(name) + up, force: k ? 0.24 : 0.4 })));
    voices.forEach((v, k) => read(notes, v, 16, unit, start, k ? 0.36 : 0.48));
  });
  return { title: 'Kanon in D-Dur', notes, length: close(notes, rounds.length * 16 * unit, 'D2 A2 F#3 D4 A4 D5') };
}

/** Ludwig van Beethoven, Für Elise (1810), Anfang, gemeinfrei. In Sechzehnteln. */
function elise(): Piece {
  const opening = 'E5 D#5 E5 B4 D5 C5|A4:2 r C4 E4 A4|B4:2 r E4 G#4 B4', theme = `${opening}|C5:2 r E4 E5 D#5|${opening.split('|').slice(0, 2).join('|')}|B4:2 r E4 C5 B4`;
  const bass = 'r:6|A2 E3 A3 r:3|E2 E3 G#3 r:3|A2 E3 A3 r:3|r:6|A2 E3 A3 r:3|E2 E3 G#3 r:3|A2 E3 A3 r:3';
  const middle = 'E5:3 G4 F5 E5|D5:3 F4 E5 D5|C5:3 E4 D5 C5|B4:2 r E4 E5 r|r E5 E6 r:2 D#5|E5 r:2 D#5 E5 D#5', middleBass = 'C3 G3 C4 r:3|G2 G3 B3 r:3|A2 E3 A3 r:3|E2 E3 E4 r:3|r:6|r:6';
  // Womit der letzte Takt des Themas weiterführt
  const again = 'A4:2 r:2 E5 D#5', on = 'A4:2 r B4 C5 D5', end = 'A4:6';
  const notes: Note[] = [], unit = 0.225;
  let at = read(notes, 'E5 D#5', 2, unit, 0, 0.42);
  const part = (r: string, l: string, force: number) => { read(notes, l, 6, unit, at, 0.32, 2); at = read(notes, r, 6, unit, at, force, 1.3); };
  for (const [last, mid] of [[again, false], [on, true], [on, true], [end, false]] as const) { part(`${theme}|${last}`, bass, 0.44); if (mid) part(middle, middleBass, 0.5); }
  return { title: 'Für Elise', notes, length: close(notes, at, 'A2 E3 C4 A4') };
}

export const PIECES: (() => Piece)[] = [prelude, canon, evening, minuet, elise];
