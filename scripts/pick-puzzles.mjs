// Wählt die Rätsel der App aus der freien Lichess-Datenbank (CC0) aus und schreibt src/shared/puzzles.json.
// Aufruf: node scripts/pick-puzzles.mjs <lichess_db_puzzle.csv.zst>
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSquare, parseUci } from 'chessops/util';

const has = (...t) => p => t.some(x => p.themes.has(x));
const not = (...t) => p => !t.some(x => p.themes.has(x));
const all = (...f) => p => f.every(x => x(p));
const calm = not('mate', 'equality', 'castling', 'enPassant', 'underPromotion', 'promotion'), two = p => p.moves.length === 4;
const M1 = has('mateIn1'), M2 = has('mateIn2');
const FORK = all(has('fork'), not('pin', 'skewer', 'discoveredAttack'), calm, two), PIN = all(has('pin'), not('fork', 'skewer', 'discoveredAttack'), calm, two);
const SKEWER = all(has('skewer'), not('fork', 'pin', 'discoveredAttack'), calm, two), DISC = all(has('discoveredAttack'), not('fork', 'pin', 'skewer'), calm, two);
// Je Kapitel: Motive im Wechsel, Wertung der ersten und letzten Stufe
const CHAPTERS = [
  { motifs: [M1], from: 450, to: 1150 }, { motifs: [FORK, PIN], from: 750, to: 1350 },
  { motifs: [SKEWER, DISC], from: 850, to: 1450 }, { motifs: [M2], from: 850, to: 1650 },
];
// Taktik: sechs Motive und eine gemischte Reihe, je drei Schwierigkeiten zu zehn Rätseln
const MOTIFS = ['fork', 'pin', 'skewer', 'discoveredAttack', 'capturingDefender', 'backRankMate'];
const only = t => p => p.themes.has(t) && !MOTIFS.some(x => x !== t && p.themes.has(x)) && not('equality', 'castling', 'enPassant', 'underPromotion', 'promotion')(p) && (t === 'backRankMate' || !p.themes.has('mate')) && p.moves.length <= 6;
// Leichte Rätsel sind je nach Motiv unterschiedlich selten, deshalb hat jedes seine eigene Startwertung
const EASIEST = { fork: 700, pin: 850, skewer: 750, discoveredAttack: 750, capturingDefender: 900, backRankMate: 700 };
const TACTIC_LEVELS = [[0, 1080], [1100, 1400], [1450, 1850]];
const DAYS = 1000, DAILY = [[600, 1000], [1250, 1600], [1850, 2250]];
const KEEP = ['mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'mate', 'fork', 'pin', 'skewer', 'discoveredAttack', 'crushing', 'advantage', 'backRankMate', 'smotheredMate', 'hangingPiece', 'trappedPiece', 'deflection', 'attraction', 'sacrifice', 'capturingDefender', 'interference', 'xRayAttack', 'zugzwang', 'quietMove', 'intermezzo', 'defensiveMove', 'advancedPawn', 'promotion'];

// Feste, aber gemischte Reihenfolge, damit ein neuer Lauf dieselbe Auswahl ergibt
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h ^ (h >>> 13)) >>> 0; };
const slots = [];
CHAPTERS.forEach((c, ch) => {
  for (let step = 0; step < 8; step++) for (let k = 0; k < 5; k++) {
    // Achte Stufe: Prüfung mit allen bisherigen Motiven
    const pool = step === 7 ? CHAPTERS.slice(0, ch + 1).flatMap(x => x.motifs).reverse() : c.motifs;
    slots.push({ test: pool[k % pool.length], rating: Math.round(c.from + ((c.to - c.from) * (step + k / 5)) / 8), found: [] });
  }
});
const tactics = [...MOTIFS.map(m => [m]), MOTIFS].flatMap(set => TACTIC_LEVELS.flatMap(([a, b]) => Array.from({ length: 10 }, (_, k) => { const m = set[(k * 5) % set.length], from = a || EASIEST[m]; return { test: only(m), rating: Math.round(from + ((b - from) * k) / 9), found: [] }; })));
// Lernweg: neun kurze Reihen zu je fünf Rätseln
const quiet = not('mate', 'equality', 'castling', 'enPassant', 'underPromotion', 'promotion');
const LEARN = [
  { test: M1, from: 620, to: 800 }, { test: all(has('hangingPiece'), quiet, p => p.moves.length <= 4), from: 750, to: 950 },
  { test: all(has('hangingPiece'), quiet, two), from: 1000, to: 1200 }, { test: all(has('defensiveMove'), quiet, two), from: 1000, to: 1300 },
  { test: all(has('opening'), quiet, not('defensiveMove'), two), from: 850, to: 1150 }, { test: all(has('pawnEndgame'), quiet, p => p.moves.length <= 6), from: 900, to: 1200 },
  // Zweite Runde: gemischte Motive, Ablenken und Hinlenken, Freibauern
  { test: p => MOTIFS.some(m => m !== 'backRankMate' && only(m)(p)), from: 1000, to: 1250 }, { test: all(has('deflection', 'attraction'), quiet, p => p.moves.length <= 6), from: 1000, to: 1300 },
  { test: all(has('advancedPawn'), not('mate', 'equality', 'castling', 'enPassant', 'underPromotion'), p => p.moves.length >= 4 && p.moves.length <= 6), from: 900, to: 1200 },
];
const learn = LEARN.flatMap(l => Array.from({ length: 5 }, (_, k) => ({ test: l.test, rating: Math.round(l.from + ((l.to - l.from) * k) / 4), near: 50, found: [] })));
// Stellungen, in denen genau eine Figur umsonst zu haben ist
const free = { test: all(has('hangingPiece'), quiet), found: [] };
function onlyFree(p) {
  const pos = Chess.fromSetup(parseFen(p.fen).unwrap()).unwrap();
  pos.play(parseUci(p.moves[0]));
  if (pos.isCheck()) return null;
  const squares = new Set();
  for (const [from, dests] of pos.allDests()) for (const to of dests) {
    if (pos.board.get(to)?.color === undefined || pos.board.get(to).color === pos.turn) continue;
    const next = pos.clone(); next.play({ from, to, ...(pos.board.get(from).role === 'pawn' && (to < 8 || to > 55) ? { promotion: 'queen' } : {}) });
    if (![...next.allDests().values()].some(d => d.has(to))) squares.add(to);
  }
  const [sq] = squares;
  return squares.size === 1 && pos.board.get(sq).role !== 'pawn' && makeSquare(sq) === p.moves[1].slice(2, 4) ? [makeFen(pos.toSetup()), makeSquare(sq)] : null;
}
const daily = DAILY.map(() => []);
let rows = 0;
const lines = createInterface({ input: createReadStream(process.argv[2]).pipe(createZstdDecompress()), crlfDelay: Infinity });
for await (const line of lines) {
  if (!rows++ ) continue;
  const f = line.split(','), rating = +f[3], pop = +f[5], plays = +f[6];
  if (+f[4] > 90 || pop < 92 || plays < 1500 || rating > 2250) continue;
  const p = { id: f[0], fen: f[1], moves: f[2].split(' '), rating, themes: new Set(f[7].split(' ')), key: hash(f[0]) };
  for (const s of [...slots, ...tactics, ...learn]) if (Math.abs(rating - s.rating) <= (s.near ?? 25) && s.test(p)) { s.found.push(p); if (s.found.length > 400) s.found = s.found.sort((a, b) => a.key - b.key).slice(0, 200); }
  if (rating < 1000 && free.test(p) && free.found.length < 3000) free.found.push(p);
  if (pop >= 95 && p.moves.length <= 8 && !p.themes.has('equality')) DAILY.forEach(([a, b], i) => { if (rating >= a && rating <= b) { daily[i].push(p); if (daily[i].length > 6000) daily[i] = daily[i].sort((x, y) => x.key - y.key).slice(0, 3000); } });
}
const used = new Set(), out = p => [p.id, p.fen, p.moves.join(' '), p.rating, [...p.themes].filter(t => KEEP.includes(t)).join(' ')];
const take = (list, what) => { const p = list.sort((a, b) => a.key - b.key).find(x => !used.has(x.id)); if (!p) throw new Error(`Zu wenige Rätsel: ${what}`); used.add(p.id); return out(p); };
const trail = slots.map((s, i) => take(s.found, `Platz ${i}`));
const days = daily.map((d, i) => Array.from({ length: DAYS }, (_, k) => take(d, `täglich ${i}, Tag ${k}`)));
// Zuletzt ziehen, damit Weg und tägliche Rätsel unverändert bleiben
const practice = tactics.map((s, i) => take(s.found, `Taktik ${i}`));
const rowsLearn = learn.map((s, i) => take(s.found, `Lernen ${i}`));
const taps = [];
for (const p of free.found.sort((a, b) => a.key - b.key)) { const t = taps.length < 6 && !used.has(p.id) && onlyFree(p); if (t) taps.push(t); }
if (taps.length < 6) throw new Error('Zu wenige Stellungen mit hängender Figur');
writeFileSync(new URL('../src/shared/puzzles.json', import.meta.url), JSON.stringify({ trail, daily: days, tactics: practice, learn: { puzzles: Array.from({ length: LEARN.length }, (_, i) => rowsLearn.slice(i * 5, i * 5 + 5)), taps } }).replaceAll('],[', '],\n[') + '\n');
console.log(`${rows - 1} Rätsel gelesen, ${trail.length} für den Weg, ${days.flat().length} tägliche und ${practice.length} für Taktik ausgewählt`);
