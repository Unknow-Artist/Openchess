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

export const PIECES: (() => Piece)[] = [prelude, evening];
