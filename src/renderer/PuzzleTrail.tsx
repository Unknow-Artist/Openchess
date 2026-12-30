import { useState } from 'react';
import { CHAPTERS, currentStep, DAILY_LEVELS, dailyPuzzles, goal, LEVELS, PER_STEP, stepCount, STEPS } from '../core/puzzles';
import { dayKey, daysUntil, inDays, ROUND, type ReviewCard } from '../core/reviews';
import { PawnTrail } from './PawnTrail';
import { Piece } from './pieces';
import type { PuzzleRun } from './PuzzleScreen';

const dayBefore = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const MAX_BACK = 30;

export function PuzzleTrail({ own, dropped, onRestore, solved, reviews, due, onReview, start, onRun }: { /** Gemerkte Fehler aus eigenen Partien */ own: number; /** Aussortierte Aufgaben */ dropped: number; onRestore(): void; reviews: ReadonlyMap<string, ReviewCard>; due: number; onReview(): void; solved: ReadonlySet<string>; start?: number; onRun(r: PuzzleRun): void }) {
  const current = currentStep(solved), [sel, setSel] = useState(start ?? Math.min(current, STEPS - 1)), [back, setBack] = useState(0);
  const day = dayBefore(back), got = stepCount(sel, solved), chapter = CHAPTERS[sel >> 3];
  const soonest = [...reviews.values()].map(c => c.due).sort()[0];
  return <PawnTrail kind="puzzle" title="Rätselweg" intro="Acht Stufen, dann wird dein Bauer umgewandelt. Jede Stufe hat fünf Rätsel." word="Stufe" current={current} selected={sel} onSelect={setSel}
    chapters={CHAPTERS.map((c, j) => ({ ...c, steps: LEVELS.map((title, k) => ({ kind: '5 Rätsel', title, done: stepCount(j * 8 + k, solved) === PER_STEP })) }))}
    picked={<><p className="soft">Stufe {sel + 1}, {PER_STEP} Rätsel</p><h2>{chapter.title}</h2><p>{LEVELS[sel % 8]}</p>
      <div className="pips" role="img" aria-label={`${got} von ${PER_STEP} gelöst`}>{Array.from({ length: PER_STEP }, (_, k) => <i key={k} className={k < got ? 'on' : ''} />)}</div>
      <button className="b" onClick={() => onRun({ kind: 'step', step: sel })}>{got === PER_STEP ? 'Wiederholen' : got || sel === current ? 'Rätsel lösen' : 'Hierher springen'}</button></>}
    extra={<><div className={`panel${due ? ' coach' : ''}`}><h2>Wiederholen</h2>
      <p>{due ? `${due} ${due === 1 ? 'Aufgabe ist' : 'Aufgaben sind'} heute fällig.${due > ROUND ? ` Eine Runde hat höchstens ${ROUND}.` : ''}` : reviews.size ? `${reviews.size} gemerkt${own ? `, davon ${own} aus deinen Partien` : ''}. Das nächste kommt ${inDays(daysUntil(dayKey(), soonest))}.` : 'Klappt ein Rätsel nicht auf Anhieb, kommt es hier nach zwei Tagen wieder. Große Fehler aus deinen Partien auch.'}</p>
      {due > 0 && <button className="b p" style={{ marginTop: 14 }} onClick={onReview}>Jetzt üben</button>}
      {dropped > 0 && <p className="soft small dropped">{dropped} aussortiert. <button onClick={onRestore}>{dropped === 1 ? 'Zurückholen' : 'Alle zurückholen'}</button></p>}</div>
      <div className="panel"><h2>Tägliche Rätsel</h2>
      <div className="daynav"><button className="b" aria-label="Einen Tag zurück" disabled={back >= MAX_BACK} onClick={() => setBack(back + 1)}>←</button><span className="soft">{back === 0 ? 'Heute, ' : back === 1 ? 'Gestern, ' : ''}{day.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}</span><button className="b" aria-label="Einen Tag vor" disabled={!back} onClick={() => setBack(back - 1)}>→</button></div>
      <div className="today">{dailyPuzzles(day).map((p, i) => <button key={p.id} onClick={() => onRun({ kind: 'daily', day: day.getTime(), level: i })}><span className="glyph"><Piece kind={(['p', 'n', 'q'] as const)[i]} /></span><span>{goal(p)}<br /><span className="soft small">{DAILY_LEVELS[i]}</span></span><span className="good">{solved.has(p.id) ? '✓' : ''}</span></button>)}</div></div></>} />;
}
