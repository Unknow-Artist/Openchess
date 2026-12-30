import { attacks } from 'chessops/attacks';
import type { Chess } from 'chessops/chess';
import { makeSan } from 'chessops/san';
import { isNormal, type NormalMove, type Role, type Square } from 'chessops/types';
import { makeSquare, parseUci, squareFile, squareRank } from 'chessops/util';
import type { Analysis, Color } from '../shared/types';
import { germanSan, other, type Ending } from './rules';
import { judge, winChance } from './uci';

/** Der Coach spricht in der Ich-Form, weil er zugleich der Gegner ist. */
export interface Advice { title: string; text: string }

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const NAME: Record<Role, [string, string]> = { pawn: ['Bauer', 'Bauern'], knight: ['Springer', 'Springer'], bishop: ['Läufer', 'Läufer'], rook: ['Turm', 'Turm'], queen: ['Dame', 'Dame'], king: ['König', 'König'] };
const der = (r: Role, own: 'dein' | 'mein') => `${own}${r === 'queen' ? 'e' : ''} ${NAME[r][0]}`;
const den = (r: Role, own: 'dein' | 'mein') => `${own}${r === 'queen' ? 'e' : 'en'} ${NAME[r][1]}`;
const big = (s: string) => s[0].toUpperCase() + s.slice(1);

const parse = (uci: string | undefined): NormalMove | null => { const m = uci ? parseUci(uci) : undefined; return m && isNormal(m) ? m : null; };
export const sanOf = (pos: Chess, uci: string) => { const m = parse(uci); return m && pos.isLegal(m) ? germanSan(makeSan(pos, m)) : uci; };
const after = (pos: Chess, m: NormalMove) => { const p = pos.clone(); p.play(m); return p; };
const isCastle = (pos: Chess, m: NormalMove) => pos.board.get(m.from)?.role === 'king' && Math.abs(squareFile(m.from) - squareFile(m.to)) > 1;

function captured(pos: Chess, m: NormalMove): Role | null {
  if (isCastle(pos, m)) return null;
  const hit = pos.board.get(m.to);
  if (hit) return hit.role;
  return pos.board.get(m.from)?.role === 'pawn' && squareFile(m.from) !== squareFile(m.to) ? 'pawn' : null;
}

function material(pos: Chess, c: Color): number {
  let sum = 0;
  for (const [, p] of pos.board) sum += p.color === c ? VALUE[p.role] : -VALUE[p.role];
  return sum;
}

/** Was die Seite am Zug in der Variante an Material gewinnt. Endet nie mitten in einem Abtausch. */
export function gain(start: Chess, pv: string[]): number {
  const pos = start.clone(), side = pos.turn, before = material(pos, side);
  for (let i = 0; i < pv.length; i++) {
    const m = parse(pv[i]);
    if (!m || !pos.isLegal(m)) break;
    if (i >= 3 && captured(pos, m) === null && !m.promotion) break;
    pos.play(m);
  }
  return material(pos, side) - before;
}

const defended = (pos: Chess, sq: Square, by: Color) => pos.kingAttackers(sq, by, pos.board.occupied).nonEmpty();

/** Doppelangriff: Zählt nur, wenn die Variante danach wirklich eines der Ziele schlägt. */
function fork(pos: Chess, pv: string[]): { role: Role; targets: { role: Role; sq: Square }[] } | null {
  const m = parse(pv[0]), next = parse(pv[2]);
  if (!m || !next) return null;
  const p = after(pos, m), me = p.board.get(m.to), victim = p.turn;
  if (!me) return null;
  const targets = [...attacks(me, m.to, p.board.occupied).intersect(p.board[victim])]
    .map(sq => ({ role: p.board.get(sq)!.role, sq }))
    .filter(t => t.role === 'king' || VALUE[t.role] > VALUE[me.role] || !defended(p, t.sq, victim));
  if (targets.length < 2 || next.from !== m.to || !targets.some(t => t.sq === next.to)) return null;
  return { role: me.role, targets: targets.sort((a, b) => (b.role === 'king' ? 99 : VALUE[b.role]) - (a.role === 'king' ? 99 : VALUE[a.role])).slice(0, 2) };
}

type Target = { role: Role; sq: Square };
/** Drei Figuren auf einer Linie: Langschrittler `by`, vorn `front`, dahinter `behind`. */
interface Line3 { by: Target; front: Target; behind: Target }
const worth = (r: Role) => (r === 'king' ? 99 : VALUE[r]);

/** Alle Linien, auf denen ein Langschrittler von `by` zwei gegnerische Figuren hintereinander trifft. */
function lines(p: Chess, by: Color): Line3[] {
  const out: Line3[] = [], occ = p.board.occupied, foes = p.board[other(by)];
  for (const sq of p.board[by]) {
    const piece = p.board.get(sq)!;
    if (piece.role !== 'bishop' && piece.role !== 'rook' && piece.role !== 'queen') continue;
    const seen = attacks(piece, sq, occ);
    for (const f of seen.intersect(foes)) for (const b of attacks(piece, sq, occ.without(f)).diff(seen).intersect(foes))
      out.push({ by: { role: piece.role, sq }, front: { role: p.board.get(f)!.role, sq: f }, behind: { role: p.board.get(b)!.role, sq: b } });
  }
  return out;
}

/** Spieß: Die wertvolle Figur vorn weicht aus, danach fällt die dahinter. */
function skewer(pos: Chess, pv: string[]): Line3 | null {
  const m = parse(pv[0]), flee = parse(pv[1]), next = parse(pv[2]);
  if (!m || !flee || !next || next.from !== m.to) return null;
  return lines(after(pos, m), pos.turn).find(l => l.by.sq === m.to && flee.from === l.front.sq && next.to === l.behind.sq
    && worth(l.front.role) > VALUE[l.by.role] && worth(l.front.role) >= worth(l.behind.role)) ?? null;
}

/** Fesselung: Die Figur vorn kann nicht weg und wird deshalb geschlagen. */
function pin(pos: Chess, pv: string[]): Line3 | null {
  const m = parse(pv[0]), answer = parse(pv[1]), next = parse(pv[2]);
  if (!m || !answer || !next || answer.from === next.to || answer.to === next.to) return null;
  const p = after(pos, m), foe = p.turn;
  return lines(p, pos.turn).find(l => next.to === l.front.sq && l.front.role !== 'king' && worth(l.behind.role) > VALUE[l.front.role]
    // Hinter der Figur muss wirklich etwas zu verlieren sein
    && (worth(l.behind.role) > VALUE[l.by.role] || !defended(p, l.behind.sq, foe))
    // Gibt der Zug Schach, geht die Figur meist deshalb verloren. Dann zählt nur die Fesselung an den König.
    && (l.behind.role === 'king' || !p.isCheck())
    // Der Zug fesselt selbst oder greift die gefesselte Figur an
    && (l.by.sq === m.to || next.from === m.to)) ?? null;
}

/** `mover` gibt die Linie frei, `by` greift dahinter `target` an. Bei Abzugsschach fällt `prey`. */
interface Discovery { mover: Target; by: Target; target: Target; prey: Target | null }
/** Abzug: Die Variante muss danach das freigelegte Ziel schlagen oder das Abzugsschach zum Schlagen nutzen. */
function discovered(pos: Chess, pv: string[]): Discovery | null {
  const m = parse(pv[0]), answer = parse(pv[1]), next = parse(pv[2]);
  if (!m || !answer || !next || isCastle(pos, m)) return null;
  const p = after(pos, m), me = pos.turn, foe = p.turn, mover = p.board.get(m.to), prey = p.board.get(next.to);
  // Das Ziel steht noch da und ist nicht erst durch die Antwort dorthin gekommen
  if (!mover || !prey || prey.color !== foe || answer.from === next.to || answer.to === next.to) return null;
  for (const sq of p.board[me]) {
    const s = p.board.get(sq)!;
    if (sq === m.to || (s.role !== 'bishop' && s.role !== 'rook' && s.role !== 'queen')) continue;
    for (const t of attacks(s, sq, p.board.occupied).diff(attacks(s, sq, pos.board.occupied)).intersect(p.board[foe])) {
      const target = { role: p.board.get(t)!.role, sq: t }, check = target.role === 'king';
      if (check ? next.from !== m.to : next.from !== sq || next.to !== t) continue;
      return { mover: { role: mover.role, sq: m.to }, by: { role: s.role, sq }, target, prey: check ? { role: prey.role, sq: next.to } : null };
    }
  }
  return null;
}

/** Grundreihenmatt: Turm oder Dame setzt auf der Grundreihe matt, und eigene Figuren, vor allem Bauern, versperren jeden Weg nach vorn. */
function isBackRank(p: Chess): boolean {
  if (!p.isCheckmate()) return false;
  const king = p.board.kingOf(p.turn)!, home = p.turn === 'white' ? 0 : 7, front = p.turn === 'white' ? 1 : 6;
  if (squareRank(king) !== home) return false;
  const row = [...attacks({ role: 'king', color: p.turn }, king, p.board.occupied)].filter(s => squareRank(s) === front);
  return row.every(s => p.board[p.turn].has(s)) && row.filter(s => p.board.pawn.has(s)).length * 2 >= row.length
    && [...p.ctx().checkers].some(s => squareRank(s) === home && (p.board.rook.has(s) || p.board.queen.has(s)));
}
/** Endet die Variante in einem Grundreihenmatt? */
function backRank(start: Chess, pv: string[]): boolean {
  const p = start.clone();
  for (const u of pv) { const m = parse(u); if (!m || !p.isLegal(m)) return false; p.play(m); }
  return isBackRank(p);
}

export type Motif = 'fork' | 'skewer' | 'discovered' | 'pin';
/** Welches Motiv die Variante der Seite am Zug belegt. */
export function motifOf(pos: Chess, pv: string[]): Motif | null {
  if (gain(pos, pv) < 1) return null;
  return fork(pos, pv) ? 'fork' : skewer(pos, pv) ? 'skewer' : discovered(pos, pv) ? 'discovered' : pin(pos, pv) ? 'pin' : null;
}
const BY: Record<Motif, string> = { fork: 'einem Doppelangriff', skewer: 'einem Spieß', discovered: 'einem Abzug', pin: 'einer Fesselung' };

const both = (t: { role: Role; sq: Square }[], own: 'dein' | 'mein') => t.map(x => `${den(x.role, own)} auf ${makeSquare(x.sq)}`).join(' und ');

/** Was an einem Zug schlecht war. Jede Aussage ist durch Stockfishs Variante belegt. */
export type Flaw = { answer: string } & (
  | { kind: 'stalemate' | 'draw' | 'material' | 'worse' }
  | { kind: 'missedMaterial'; motif: Motif | null }
  | ({ kind: 'skewer' | 'pin' } & Line3)
  | ({ kind: 'discovered' } & Discovery)
  | { kind: 'pinnedDefender'; role: Role; sq: string; defender: Target }
  | { kind: 'mated' | 'missedMate'; inMoves: number; backRank?: boolean }
  | { kind: 'hanging' | 'outnumbered'; role: Role; sq: string }
  | { kind: 'trade'; role: Role; taker: Role; sq: string }
  | { kind: 'fork'; role: Role; targets: Target[] });

/** `line` gilt nach dem Zug, `best` davor. */
export function diagnose(before: Chess, played: string, line: Analysis, best: Analysis): Flaw {
  const m = parse(played)!, pos = after(before, m), me = before.turn;
  if (pos.isStalemate()) return { kind: 'stalemate', answer: '' };
  // Ohne Variante ist die Partie vorbei, zum Beispiel durch Wiederholung
  const reply = parse(line.pv[0]);
  if (pos.isEnd() || !reply) return { kind: 'draw', answer: '' };
  const answer = sanOf(pos, line.pv[0]);
  const mateFor = (a: Analysis, c: Color) => (a.mate !== null && a.mate !== 0 && (a.mate > 0) === (c === 'white') ? Math.abs(a.mate) : null);
  const mated = mateFor(line, other(me)), missed = mateFor(best, me);
  if (mated) return { kind: 'mated', inMoves: mated, backRank: backRank(pos, line.pv), answer };
  const won = gain(pos, line.pv), hit = captured(pos, reply);
  if (hit && won >= 1 && pos.board.get(reply.to)) {
    const sq = makeSquare(reply.to), taker = pos.board.get(reply.from)!.role;
    if (!defended(after(pos, reply), reply.to, me)) return { kind: 'hanging', role: hit, sq, answer };
    // Der Schlagzug ist nur der Auftakt, die Beute steht hinter der freigegebenen Linie
    const d = discovered(pos, line.pv);
    if (d) return { kind: 'discovered', ...d, answer };
    if (VALUE[taker] >= VALUE[hit]) {
      // Deckt nur eine Figur, die gefesselt ist, dann deckt in Wahrheit niemand
      const p = after(pos, reply), guards = [...p.kingAttackers(reply.to, me, p.board.occupied)], pinned = p.ctx().blockers;
      if (guards.every(s => !p.dests(s).has(reply.to))) { const d = guards.find(s => pinned.has(s)); if (d !== undefined) return { kind: 'pinnedDefender', role: hit, sq, defender: { role: p.board.get(d)!.role, sq: d }, answer }; }
    }
    return VALUE[taker] < VALUE[hit] ? { kind: 'trade', role: hit, taker, sq, answer } : { kind: 'outnumbered', role: hit, sq, answer };
  }
  const f = won >= 0 ? fork(pos, line.pv) : null;
  if (f) return { kind: 'fork', ...f, answer };
  if (won >= 1) {
    const s = skewer(pos, line.pv), d = s ? null : discovered(pos, line.pv), n = s || d ? null : pin(pos, line.pv);
    if (s) return { kind: 'skewer', ...s, answer };
    if (d) return { kind: 'discovered', ...d, answer };
    if (n) return { kind: 'pin', ...n, answer };
  }
  if (won >= 2) return { kind: 'material', answer };
  if (missed) return { kind: 'missedMate', inMoves: missed, backRank: backRank(before, best.pv), answer };
  return gain(before, best.pv) >= 2 ? { kind: 'missedMaterial', motif: motifOf(before, best.pv), answer } : { kind: 'worse', answer };
}

/** Soll der Coach bei diesem Zug anhalten? Ein Remis ist nur dann ein Fehler, wenn du vorher klar besser standest. */
export function isBlunder(played: string, before: Analysis, now: Analysis, white: boolean, ending: Ending | null): boolean {
  if (ending) return winChance(white ? before.cp : -before.cp) >= 65;
  return before.best !== played && judge(before.cp, now.cp, white) === 'patzer';
}
/** Schon bei „Fehler“ nachrechnen: So fallen Fehlalarme weg, und knapp übersehene Patzer werden gefunden. */
export function needsSecondLook(played: string, before: Analysis, now: Analysis, white: boolean, ending: Ending | null): boolean {
  if (ending) return winChance(white ? before.cp : -before.cp) >= 60;
  const v = judge(before.cp, now.cp, white);
  return before.best !== played && (v === 'fehler' || v === 'patzer');
}

const it = (r: Role) => (r === 'queen' ? 'sie' : 'ihn'), er = (r: Role) => (r === 'queen' ? 'sie' : 'er'), on = (t: Target) => `auf ${makeSquare(t.sq)}`;

/** Warnung in der Coach-Partie. Verrät den besseren Zug nicht. */
export function explainMistake(before: Chess, played: string, line: Analysis, best: Analysis): Advice {
  const san = sanOf(before, played), f = diagnose(before, played, line, best), title = `Warte, ${san} ist ein großer Fehler`;
  switch (f.kind) {
    case 'stalemate': return { title: `Warte, nach ${san} ist es patt`, text: 'Ich habe keinen erlaubten Zug mehr und stehe nicht im Schach. Das ist nur Remis. Lass mir ein freies Feld oder gib Schach.' };
    case 'draw': return { title: `Warte, nach ${san} ist es remis`, text: 'Damit endet die Partie unentschieden. Du standest vorher besser.' };
    case 'mated': if (f.backRank) return { title, text: `${f.inMoves === 1 ? `Mit ${f.answer} setze ich dich auf der Grundreihe matt.` : `Nach ${f.answer} kann ich dich in ${f.inMoves} Zügen auf der Grundreihe matt setzen.`} Deine eigenen Bauern versperren deinem König den Weg. Ein Luftloch hilft, zum Beispiel ein kleiner Zug mit dem Randbauern.` };
      return { title, text: f.inMoves === 1 ? `Mit ${f.answer} setze ich dich sofort matt. Schau zuerst, welche Schachs ich geben kann.` : `Nach ${f.answer} kann ich in ${f.inMoves} Zügen matt setzen. Achte auf die Felder rund um deinen König.` };
    case 'hanging': return { title, text: `${big(der(f.role, 'dein'))} auf ${f.sq} ist nicht gedeckt. Mit ${f.answer} nehme ich ${it(f.role)} einfach weg. Prüfe vor jedem Zug, ob alle deine Figuren geschützt sind.` };
    case 'trade': return { title, text: `Mit ${f.answer} tausche ich ${den(f.taker, 'mein')} gegen ${den(f.role, 'dein')}. ${big(der(f.role, 'dein'))} ist mehr wert, das lohnt sich nur für mich.` };
    case 'outnumbered': return { title, text: `Auf ${f.sq} greife ich öfter an, als du verteidigst. Nach ${f.answer} verlierst du dort Material. Zähle Angreifer und Verteidiger.` };
    case 'fork': return { title, text: `Nach ${f.answer} greift ${der(f.role, 'mein')} ${both(f.targets, 'dein')} gleichzeitig an. Beides zugleich zu retten ist schwer.` };
    case 'skewer': return { title, text: `${f.answer} ist ein Spieß: ${big(der(f.by.role, 'mein'))} greift ${den(f.front.role, 'dein')} ${on(f.front)} an. Weicht ${er(f.front.role)} aus, schlage ich dahinter ${den(f.behind.role, 'dein')} ${on(f.behind)}.` };
    case 'discovered': return { title, text: `${f.answer} ist ein Abzug: ${big(der(f.mover.role, 'mein'))} gibt die Linie frei, und ${der(f.by.role, 'mein')} ${on(f.by)} ${f.prey ? `gibt Schach. Während du darauf reagierst, schlage ich ${den(f.prey.role, 'dein')} ${on(f.prey)}` : `greift ${den(f.target.role, 'dein')} ${on(f.target)} an`}.` };
    case 'pin': return { title, text: `Nach ${f.answer} hast du ein Problem mit einer Fesselung: ${big(der(f.front.role, 'dein'))} ${on(f.front)} ${f.behind.role === 'king' ? `darf nicht wegziehen, weil dahinter dein König ${on(f.behind)} steht` : `kann nicht gut wegziehen, weil dahinter ${der(f.behind.role, 'dein')} ${on(f.behind)} steht`}. So kann ich ${it(f.front.role)} gewinnen.` };
    case 'pinnedDefender': return { title, text: `${big(der(f.defender.role, 'dein'))} ${on(f.defender)} ist gefesselt und kann ${f.sq} nicht wirklich decken. Mit ${f.answer} nehme ich ${den(f.role, 'dein')} einfach weg.` };
    case 'material': return { title, text: `Nach ${f.answer} gewinne ich in wenigen Zügen Material. Der Pfeil zeigt dir, womit es losgeht.` };
    case 'missedMate': return { title: `Warte, ${san} lässt ein Matt aus`, text: f.backRank ? `Du kannst mich ${f.inMoves === 1 ? 'in einem Zug' : `in ${f.inMoves} Zügen`} auf der Grundreihe matt setzen. Meine eigenen Bauern versperren meinem König den Weg.` : f.inMoves === 1 ? 'Du kannst in einem Zug matt setzen. Prüfe alle deine Schachs.' : `Du hattest ein Matt in ${f.inMoves} Zügen. Prüfe zuerst alle Züge, die Schach geben.` };
    case 'missedMaterial': return { title, text: f.motif ? `Du konntest mit ${BY[f.motif]} Material gewinnen, und dieser Zug lässt die Chance aus. Findest du ${f.motif === 'pin' ? 'sie' : 'ihn'}?` : 'Du hattest die Chance, Material zu gewinnen, und dieser Zug lässt sie aus. Such nach Schlagzügen und Angriffen.' };
    case 'worse': return { title, text: `Nach ${f.answer} stehe ich deutlich besser. Such einen Zug, der das verhindert.` };
  }
}

/** Dieselbe Erklärung für die Analyse, aus Sicht eines Zuschauers. `mine` heißt: Du hast den Fehler gemacht. */
export function describeFlaw(f: Flaw, mine: boolean, bot: string): string {
  const name = bot === 'Coach' ? 'der Coach' : bot, Name = big(name), von = bot === 'Coach' ? 'vom Coach' : `von ${bot}`;
  const art = (r: Role) => (r === 'queen' ? 'die' : 'der'), artAcc = (r: Role) => (r === 'queen' ? 'die' : 'den');
  const victim = (r: Role) => (mine ? big(der(r, 'dein')) : `${big(art(r))} ${NAME[r][0]} ${von}`);
  const victimAcc = (r: Role) => (mine ? den(r, 'dein') : `${artAcc(r)} ${NAME[r][1]} ${von}`);
  const victimNom = (r: Role) => (mine ? der(r, 'dein') : `${art(r)} ${NAME[r][0]}`);
  const punisher = (r: Role) => (mine ? `${art(r)} ${NAME[r][0]} ${von}` : der(r, 'dein'));
  const can = mine ? `${Name} kann` : 'Du kannst', loser = mine ? 'Du' : Name, verb = (du: string, er: string) => (mine ? du : er);
  switch (f.kind) {
    case 'stalemate': return 'Danach ist es patt: Es gibt keinen erlaubten Zug mehr, aber auch kein Schach. Mehr als Remis ist nicht mehr drin.';
    case 'draw': return `Damit endet die Partie unentschieden. ${loser} ${verb('standest', 'stand')} vorher besser.`;
    case 'mated': if (f.backRank) return `${can} jetzt mit ${f.answer} ${f.inMoves === 1 ? 'auf der Grundreihe matt setzen' : `ein Grundreihenmatt in ${f.inMoves} Zügen beginnen`}. Die eigenen Bauern versperren dem König den Weg.`;
      return f.inMoves === 1 ? `${can} jetzt mit ${f.answer} sofort matt setzen.` : `${can} jetzt mit ${f.answer} ein Matt in ${f.inMoves} Zügen beginnen.`;
    case 'hanging': return `${victim(f.role)} auf ${f.sq} ist nicht gedeckt. ${can} ${it(f.role)} mit ${f.answer} einfach schlagen.`;
    case 'trade': return `${can} mit ${f.answer} ${victimAcc(f.role)} schlagen und gibt dafür höchstens ${f.taker === 'queen' ? 'die' : 'einen'} ${NAME[f.taker][1]}. ${big(art(f.role))} ${NAME[f.role][0]} ist mehr wert.`.replace(/^Du kannst (.*) und gibt/, 'Du kannst $1 und gibst');
    case 'outnumbered': return `Auf ${f.sq} gibt es mehr Angreifer als Verteidiger. Nach ${f.answer} ${verb('verlierst du', `verliert ${name}`)} dort Material.`;
    case 'fork': return `Nach ${f.answer} greift ${punisher(f.role)} ${f.targets.map(t => `${mine ? den(t.role, 'dein') : `${artAcc(t.role)} ${NAME[t.role][1]}`} auf ${makeSquare(t.sq)}`).join(' und ')} gleichzeitig an.`;
    case 'skewer': return `${f.answer} ist ein Spieß: ${big(punisher(f.by.role))} greift ${victimAcc(f.front.role)} ${on(f.front)} an. Weicht ${er(f.front.role)} aus, fällt dahinter ${victimNom(f.behind.role)} ${on(f.behind)}.`;
    case 'discovered': return `${f.answer} ist ein Abzug: ${big(punisher(f.mover.role))} gibt die Linie frei, und ${mine ? `${art(f.by.role)} ${NAME[f.by.role][0]}` : der(f.by.role, 'dein')} ${on(f.by)} ${f.prey ? `gibt Schach. Danach fällt ${victimNom(f.prey.role)} ${on(f.prey)}` : `greift ${victimAcc(f.target.role)} ${on(f.target)} an`}.`;
    case 'pin': return `${victim(f.front.role)} ${on(f.front)} ist nach ${f.answer} gefesselt: Dahinter steht ${victimNom(f.behind.role)} ${on(f.behind)}. Deshalb geht ${er(f.front.role)} verloren.`;
    case 'pinnedDefender': return `${victim(f.defender.role)} ${on(f.defender)} ist gefesselt und kann ${f.sq} nicht wirklich decken. ${can} dort mit ${f.answer} einfach schlagen.`;
    case 'material': return `Nach ${f.answer} ${verb('verlierst du', `verliert ${name}`)} in wenigen Zügen Material.`;
    case 'missedMate': return `${loser} ${verb('hattest', 'hatte')} ein ${f.backRank ? 'Grundreihenmatt' : 'Matt'} in ${f.inMoves} ${f.inMoves === 1 ? 'Zug' : 'Zügen'} und ${verb('hast', 'hat')} es ausgelassen.`;
    case 'missedMaterial': return `${loser} ${verb('konntest', 'konnte')} ${f.motif ? `mit ${BY[f.motif]} ` : ''}Material gewinnen. Dieser Zug lässt die Chance aus.`;
    case 'worse': return `Nach ${f.answer} ${mine ? `steht ${name}` : 'stehst du'} deutlich besser da als vorher.`;
  }
}

const ABZUG: Advice = { title: 'Ein Abzug ist möglich', text: 'Eine deiner Figuren versperrt einer anderen die Linie. Was wird angegriffen, wenn sie wegzieht?' };

/** Der Tipp vor deinem Zug: nennt die Idee, aber nicht den Zug. */
export function tipFor(pos: Chess, a: Analysis): Advice {
  const me = pos.turn, foe = other(me), m = parse(a.pv[0] ?? a.best ?? undefined);
  if (!m || !pos.isLegal(m)) return { title: 'Nimm dir einen Moment', text: 'Welche meiner Figuren greift gerade etwas an?' };
  const role = pos.board.get(m.from)!.role, hit = captured(pos, m), next = after(pos, m), won = gain(pos, a.pv);
  const mate = a.mate !== null && (a.mate > 0) === (me === 'white') ? Math.abs(a.mate) : null;

  if (mate === 1) return { title: 'Du kannst matt setzen!', text: isBackRank(next) ? 'Mein König ist auf der Grundreihe hinter seinen eigenen Bauern eingesperrt.' : 'Es geht in einem einzigen Zug. Prüfe alle deine Schachs.' };
  if (mate && mate <= 4) return { title: `Es gibt ein Matt in ${mate} Zügen`, text: next.isCheck() ? 'Es beginnt mit einem Schach. Welches lässt mir die wenigsten Antworten?' : 'Es beginnt mit einem ruhigen Zug. Welche Fluchtfelder hat mein König noch?' };
  if (pos.isCheck()) return { title: 'Du stehst im Schach', text: hit ? 'Du kannst ziehen, etwas dazwischenstellen oder schlagen. Hier lohnt es sich, ans Schlagen zu denken.' : role === 'king' ? 'Hier hilft ein Königszug. Welches Feld ist am sichersten?' : 'Du musst nicht unbedingt mit dem König ziehen. Kannst du etwas dazwischenstellen?' };

  if (hit && won >= 1) {
    if (!defended(next, m.to, foe)) return { title: 'Bei mir steht etwas ungeschützt', text: hit === 'pawn' ? 'Einen meiner Bauern kannst du einfach mitnehmen. Welchen?' : 'Eine meiner Figuren kannst du einfach schlagen. Welche ist nicht gedeckt?' };
    if (discovered(pos, a.pv)) return ABZUG;
    if (VALUE[role] < VALUE[hit]) return { title: 'Ein guter Tausch wartet', text: 'Du kannst eine Figur schlagen, die mehr wert ist als deine eigene.' };
    return { title: 'Zähl mal nach', text: `Schau dir das Feld ${makeSquare(m.to)} an. Wie viele Angreifer hast du dort, wie viele Verteidiger habe ich?` };
  }
  if (won >= 2) {
    if (fork(pos, a.pv)) return { title: 'Ein Doppelangriff ist möglich', text: `${big(der(role, 'dein'))} kann zwei Ziele gleichzeitig angreifen. Findest du das Feld?` };
    const kind = motifOf(pos, a.pv);
    if (kind === 'skewer') return { title: 'Ein Spieß ist möglich', text: 'Bei mir stehen zwei Figuren hintereinander auf einer Linie. Greif die vordere an, dann fällt die hintere.' };
    if (kind === 'discovered') return ABZUG;
    if (kind === 'pin') return { title: 'Nutze eine Fesselung', text: 'Eine meiner Figuren kann nicht wegziehen, weil dahinter etwas Wertvolleres steht. Welche ist es?' };
    return { title: 'Du kannst Material gewinnen', text: next.isCheck() ? 'Fang mit einem Schach an und schau, was danach frei wird.' : `Eine wichtige Rolle spielt ${der(role, 'dein')} auf ${makeSquare(m.from)}.` };
  }

  if (a.threat) {
    const flipped = pos.clone();
    flipped.turn = foe; flipped.epSquare = undefined;
    const t = parse(a.threat);
    if (t && flipped.isLegal(t)) {
      const target = captured(flipped, t), then = after(flipped, t);
      if (then.isCheckmate()) return { title: 'Achtung, ich drohe matt!', text: isBackRank(then) ? 'Dein König ist auf der Grundreihe hinter deinen eigenen Bauern eingesperrt. Wie gibst du ihm Luft?' : `Das Feld ${makeSquare(t.to)} ist die Schwachstelle. Wie schützt du es?` };
      if (target && target !== 'pawn') return { title: `${big(der(target, 'dein'))} auf ${makeSquare(t.to)} ist in Gefahr`, text: 'Ich kann mit Gewinn schlagen. Du kannst wegziehen, decken oder etwas Stärkeres drohen.' };
      if (target) return { title: `Ich habe deinen Bauern auf ${makeSquare(t.to)} im Blick`, text: 'Kannst du ihn decken oder selbst etwas angreifen?' };
      const f = fork(flipped, a.threatPv);
      if (f) return { title: 'Achtung, ich plane einen Doppelangriff', text: `Ich will ${both(f.targets, 'dein')} gleichzeitig angreifen.` };
      const ds = discovered(flipped, a.threatPv);
      if (ds) return { title: 'Achtung, ich plane einen Abzug', text: `Zieht ${der(ds.mover.role, 'mein')} auf ${makeSquare(t.from)} weg, ${ds.prey ? `gibt ${der(ds.by.role, 'mein')} ${on(ds.by)} Schach` : `greift ${der(ds.by.role, 'mein')} ${on(ds.by)} ${den(ds.target.role, 'dein')} ${on(ds.target)} an`}.` };
      const sk = skewer(flipped, a.threatPv), pn = sk ? null : pin(flipped, a.threatPv);
      if (sk) return { title: 'Achtung, ich plane einen Spieß', text: `${big(der(sk.front.role, 'dein'))} ${on(sk.front)} und ${der(sk.behind.role, 'dein')} ${on(sk.behind)} stehen auf einer Linie.` };
      if (pn) return { title: 'Vorsicht, Fesselung', text: `${big(der(pn.front.role, 'dein'))} ${on(pn.front)} kommt schlecht weg, denn dahinter steht ${der(pn.behind.role, 'dein')} ${on(pn.behind)}.` };
    }
  }

  const home = me === 'white' ? 0 : 7, minorAtHome = (role === 'knight' || role === 'bishop') && squareRank(m.from) === home;
  if (isCastle(pos, m)) return { title: 'Bring deinen König in Sicherheit', text: 'Er steht noch in der Mitte. Es gibt einen Zug, der König und Turm zugleich hilft.' };
  if (hit) return { title: 'Ein Abtausch ist möglich', text: `Schau dir das Feld ${makeSquare(m.to)} an. Wer steht nach dem Tausch besser da?` };
  if (minorAtHome) return { title: 'Hol eine neue Figur ins Spiel', text: `${big(der(role, 'dein'))} auf ${makeSquare(m.from)} steht noch auf dem Startfeld. Wo wirkt er am besten?` };
  if (role === 'pawn') {
    const file = squareFile(m.to), rank = me === 'white' ? squareRank(m.to) : 7 - squareRank(m.to);
    if (m.promotion) return { title: 'Dein Bauer ist fast am Ziel', text: 'Noch ein Schritt bis zur Umwandlung.' };
    if (rank >= 5) return { title: 'Dein Bauer will nach vorn', text: 'Ein weit vorgerückter Bauer bindet meine Figuren. Kannst du ihn unterstützen?' };
    if (file >= 2 && file <= 4 && rank >= 2 && pos.fullmoves <= 12) return { title: 'Kämpfe um die Mitte', text: 'Ein Bauernzug hilft dir, mehr Raum im Zentrum zu bekommen.' };
    return { title: 'Ein kleiner Bauernzug hilft', text: 'Welcher Bauer nimmt meinen Figuren ein gutes Feld weg oder gibt deinen mehr Platz?' };
  }
  if (next.isCheck()) return { title: 'Ein Schach kann nützlich sein', text: 'Prüfe, welches Schach deine Stellung verbessert.' };
  if (role === 'king') return { title: 'Denk an deinen König', text: pos.board.queen.isEmpty() ? 'Ohne Damen wird der König zur starken Figur. Er darf mitspielen.' : 'Ein ruhiger Königszug macht deine Stellung sicherer.' };
  if (role === 'rook') return { title: 'Gib einem Turm mehr Arbeit', text: 'Türme lieben offene Linien. Welche Linie ist frei oder wird es bald?' };
  return { title: 'Verbessere eine Figur', text: `${big(der(role, 'dein'))} auf ${makeSquare(m.from)} kann ein besseres Feld bekommen.` };
}
