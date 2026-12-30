import { useEffect, useMemo, useState } from 'react';
import type { PieceKey } from '../core/bots';
import { CHAPTERS, currentStep, DAILY_LEVELS, dailyPuzzles, goal, idea, isSolution, LEVELS, PER_STEP, puzzleAt, puzzleById, stepCount, stepPuzzles, STEPS, TACTIC_LEVELS, tacticPuzzles, type Puzzle } from '../core/puzzles';
import { LEARN_STEPS, learnPuzzles } from '../core/learn';
import { dayKey, daysUntil, inDays, type ReviewCard } from '../core/reviews';
import type { Mistake } from '../core/mistakes';
import { MOTIFS } from '../core/tactics';
import { isPromotion, other, replay } from '../core/rules';
import { Board } from './Board';
import { Promoted } from './Finish';
import { OwnMistake } from './OwnMistake';
import { Promotion } from './Promotion';
import { play as sound } from './sound';

export type PuzzleRun = { kind: 'step'; step: number } | { kind: 'daily'; day: number; level: number } | { kind: 'tactic'; motif: number; level: number } | { kind: 'learn'; step: number; set: number } | { kind: 'review'; ids: string[] };
interface Props { run: PuzzleRun; solved: ReadonlySet<string>; reviews: ReadonlyMap<string, ReviewCard>; mistakes: ReadonlyMap<string, Mistake>; onSolve(id: string, clean: boolean): void; /** Erster Fehlversuch oder erste Hilfe */ onMiss(id: string): void; /** Nur Wiederholung: aussortieren oder zurückholen */ onDrop(id: string, drop: boolean): void; onBack(step?: number): void; /** Nur Lernweg: Abschluss des Schritts */ finish?: React.ReactNode; onAll?(): void }

export function PuzzleScreen({ run, solved, reviews, mistakes, onSolve, onMiss, onDrop, onBack, finish, onAll }: Props) {
  const list = useMemo((): (Puzzle | Mistake)[] => (run.kind === 'step' ? stepPuzzles(run.step) : run.kind === 'learn' ? learnPuzzles(run.set) : run.kind === 'review' ? run.ids.flatMap(id => puzzleById(id) ?? mistakes.get(id) ?? []) : run.kind === 'tactic' ? tacticPuzzles(run.motif, run.level) : dailyPuzzles(new Date(run.day))), [run]);
  // Mit dem ersten ungelösten Rätsel beginnen, beim Wiederholen von vorn
  const [review] = useState(() => run.kind === 'review' || list.every(p => solved.has(p.id)));
  const [i, setI] = useState(() => (run.kind === 'daily' ? run.level : review ? 0 : list.findIndex(p => !solved.has(p.id))));
  const [won, setWon] = useState(false), p = list[i];
  const [cleans, setCleans] = useState<Record<string, boolean>>({}), card = reviews.get(p.id), again = card && daysUntil(dayKey(), card.due);

  // Aussortiert in dieser Runde. Das letzte lässt sich sofort zurückholen.
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set()), [last, setLast] = useState<number | null>(null), [over, setOver] = useState(false);

  // Stufen und Taktik-Reihen laufen der Reihe nach, die täglichen Rätsel sind frei wählbar
  const series = run.kind !== 'daily', size = list.length;
  const stepDone = series && (review ? i === size - 1 : list.every(x => solved.has(x.id))), step = run.kind === 'step' ? run.step : 0;
  const next = series ? (review ? (i < size - 1 ? i + 1 : -1) : list.findIndex((x, k) => k !== i && !solved.has(x.id))) : [1, 2].map(k => (i + k) % 3).find(k => !solved.has(list[k].id)) ?? -1;
  useEffect(() => { if (won && stepDone) onAll?.(); }, [won, stepDone]);
  const promoted = run.kind === 'step' && won && stepDone && !review && [...Array(8).keys()].every(k => stepCount((step >> 3) * 8 + k, solved) === PER_STEP);
  const chapter = CHAPTERS[step >> 3], cur = currentStep(solved);

  const own = 'prior' in p, it = own ? 'Diese Stellung' : 'Dieses Rätsel';
  const note = !won ? null : cleans[p.id] ? (run.kind !== 'review' ? null : again ? `Auf Anhieb richtig! Zur Sicherheit kommt ${own ? 'sie' : 'es'} ${inDays(again)} noch einmal.` : `Das sitzt. ${it} kommt nicht mehr wieder.`) : again ? `${it} kommt ${inDays(again)} zur Wiederholung.` : null;
  const solvedNow = (clean: boolean) => { sound('right'); setWon(true); setCleans({ ...cleans, [p.id]: clean }); setLast(null); onSolve(p.id, clean); };
  const toNext = <button className="b p" autoFocus onClick={() => { setWon(false); setI(next); }}>{'prior' in (list[next] ?? p) ? 'Nächste Stellung' : 'Nächstes Rätsel'}</button>;
  const left = size - dropped.size, home = <button className="b p" autoFocus onClick={() => onBack()}>Zum Rätselweg</button>;
  const drop = () => { onDrop(p.id, true); setDropped(new Set(dropped).add(p.id)); setLast(i); setWon(false); if (next >= 0) setI(next); else setOver(true); };
  const undo = () => { const id = list[last!].id; onDrop(id, false); setDropped(new Set([...dropped].filter(x => x !== id))); setI(last!); setLast(null); setWon(false); setOver(false); };
  const undoBar = last !== null && <div className="panel undo" role="status"><span>Aussortiert. Das kommt nicht mehr wieder.</span><button className="b" onClick={undo}>Rückgängig</button></div>;
  const dropRow = run.kind === 'review' && <>{undoBar}<div className="btns"><button className="b" onClick={drop}>Nicht mehr üben</button></div></>;
  const roundDone = <div className="panel coach"><h2>Runde geschafft</h2><p>{left ? `${list.filter(x => cleans[x.id] && !dropped.has(x.id)).length} von ${left} auf Anhieb gelöst.` : 'Du hast alles aussortiert.'}</p></div>;
  if (over) return <div className="narrow">{roundDone}{undoBar}<div className="btns">{home}</div></div>;
  if ('prior' in p) return <OwnMistake key={p.id} mistake={p} label={`Wiederholung, Aufgabe ${i + 1} von ${size}`} note={note} onMiss={() => onMiss(p.id)} onSolved={solvedNow}
    after={<>{won && <>{stepDone && roundDone}<div className="btns">{next >= 0 ? toNext : home}</div></>}{dropRow}</>} />;

  return <Solve key={p.id} puzzle={p} theme={run.kind === 'tactic' ? MOTIFS[run.motif]?.theme : undefined} label={run.kind === 'review' ? `Wiederholung, Aufgabe ${i + 1} von ${size}` : run.kind === 'step' ? `Stufe ${run.step + 1}, Rätsel ${i + 1} von ${size}` : run.kind === 'learn' ? `Schritt ${run.step + 1}, Rätsel ${i + 1} von ${size}` : run.kind === 'tactic' ? `${TACTIC_LEVELS[run.level]}, Rätsel ${i + 1} von ${size}` : `Tägliches Rätsel, ${DAILY_LEVELS[i]}`}
    sub={run.kind === 'review' ? 'Das hat beim letzten Mal nicht auf Anhieb geklappt' : run.kind === 'step' ? `${chapter.title}, ${LEVELS[step % 8]}` : run.kind === 'learn' ? LEARN_STEPS[run.step].title : run.kind === 'tactic' ? (MOTIFS[run.motif]?.name ?? 'Gemischt, das Motiv verrate ich nicht') : new Date(run.day).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}
    onMiss={() => onMiss(p.id)} onSolved={solvedNow}
    note={note}
    after={<>{won && (finish && stepDone ? finish : <>
      {promoted ? <Promoted piece={chapter.piece} rank={chapter.rank} />
        : stepDone && run.kind === 'review' ? roundDone
        : stepDone && <div className="panel coach"><h2>{run.kind === 'tactic' ? `${MOTIFS[run.motif]?.name ?? 'Gemischt'}, ${TACTIC_LEVELS[run.level]}: geschafft` : `Stufe ${step + 1} geschafft`}</h2></div>}
      <div className="btns">{next >= 0 ? toNext : <button className="b p" autoFocus onClick={() => onBack(run.kind === 'step' ? Math.min(cur, STEPS - 1) : undefined)}>{run.kind === 'step' ? 'Weiter auf dem Weg' : run.kind === 'tactic' ? 'Zurück zur Taktik' : 'Zum Rätselweg'}</button>}</div></>)}{dropRow}</>} />;
}

type Note = 'start' | 'right' | 'wrong';
function Solve({ puzzle: p, theme, label, sub, onSolved, onMiss, note: extra, after }: { onMiss(): void; note: string | null; puzzle: Puzzle; theme?: string; label: string; sub: string; onSolved(clean: boolean): void; after: React.ReactNode }) {
  // n: gespielte Züge. Ungerade heißt, du bist dran.
  const [n, setN] = useState(0), [tried, setTried] = useState<string | null>(null), [note, setNote] = useState<Note>('start');
  const [help, setHelp] = useState<0 | 1 | 2>(0), [clean, setClean] = useState(true), [done, setDone] = useState(false), [promo, setPromo] = useState<[string, string] | null>(null);
  const me = useMemo(() => puzzleAt(p, 1).turn, [p]);
  const snap = useMemo(() => (tried ? replay([...p.moves.slice(0, n), tried], p.fen) : puzzleAt(p, n)), [p, n, tried]);
  const mine = n % 2 === 1 && !tried && !done, total = p.moves.length / 2;

  // Gegnerzug mit kurzer Pause, falscher Zug geht von selbst zurück
  useEffect(() => {
    if (done) return;
    if (tried) { const t = setTimeout(() => setTried(null), 700); return () => clearTimeout(t); }
    if (n % 2 === 0) { const t = setTimeout(() => setN(n + 1), n ? 450 : 700); return () => clearTimeout(t); }
  }, [n, tried, done]);

  const miss = () => { if (clean) { setClean(false); onMiss(); } };
  const play = (uci: string) => {
    if (!mine) return;
    if (!isSolution(p, n, uci)) { setTried(uci); setNote('wrong'); sound('wrong'); miss(); return; }
    setHelp(0); setNote('right');
    const mate = uci !== p.moves[n] && replay([...p.moves.slice(0, n), uci], p.fen).ending;
    // Ein anderes Matt ist genauso gut
    if (mate) { setTried(uci); setDone(true); onSolved(clean); return; }
    setN(n + 1);
    if (n + 1 === p.moves.length) { setDone(true); onSolved(clean); }
  };
  const showHelp = () => { miss(); setHelp(help === 0 ? 1 : 2); };
  const line = useMemo(() => replay(p.moves, p.fen).sans.slice(1), [p]), motif = idea(p, theme);

  return <div className="split">
    <div><div className="player"><strong>{label}</strong><span className="soft">{mine ? 'Du bist am Zug' : done ? 'Gelöst' : ''}</span></div>
      <Board snap={snap} orientation={me} movable={mine ? me : undefined} hint={mine && help === 1 ? p.moves[n].slice(0, 2) : null} arrows={mine && help === 2 ? [{ uci: p.moves[n], kind: 'best' }] : []}
        onMove={(a, b) => (isPromotion(snap.pos, a, b) ? setPromo([a, b]) : play(a + b))}>
        {promo && <Promotion color={me} onPick={(k: PieceKey | null) => { const [a, b] = promo; setPromo(null); if (k) play(a + b + k); }} />}
      </Board></div>
    <div className="side">
      <div className="head" style={{ margin: 0 }}><p className="soft">{sub}</p><h1>{goal(p)}</h1><p className="soft">Du spielst {me === 'white' ? 'Weiß' : 'Schwarz'}.{total > 1 && ` ${Math.ceil(n / 2) || 1}. Zug von ${total}.`}</p></div>
      <div className="panel" aria-live="polite">
        {done ? <><h2 className="good">Gelöst!</h2><p>{motif ?? (snap.ending?.reason === 'Matt' ? 'Schönes Matt.' : 'Starker Zug.')}</p><p className="soft">Lösung: {line.join(', ')}</p>{extra && <p className="again">{extra}</p>}</>
          : note === 'wrong' ? <><h2 className="bad">Das ist es noch nicht</h2><p>Es gibt einen stärkeren Zug. Versuch es noch mal.</p></>
          : note === 'right' ? <><h2 className="good">Richtig!</h2><p>Und jetzt weiter.</p></>
          : <><h2>{n ? `${other(me) === 'white' ? 'Weiß' : 'Schwarz'} hat gerade ${replay(p.moves.slice(0, 1), p.fen).sans[0]} gespielt` : 'Schau dir die Stellung an'}</h2><p>Prüfe zuerst Schachs, dann Schlagzüge, dann Drohungen.</p></>}
      </div>
      {!done && <div className="btns"><button className="b" disabled={!mine || help === 2} onClick={showHelp}>{help ? 'Zug zeigen' : 'Hinweis geben'}</button></div>}
      {after}
    </div>
  </div>;
}
