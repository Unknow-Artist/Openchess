import { useEffect, useMemo, useState, type PointerEvent } from 'react';
import { botById } from '../core/bots';
import { endedEval, reviewGame, type Review as Result, type ReviewedMove } from '../core/review';
import { replay } from '../core/rules';
import { VERDICTS, winChance } from '../core/uci';
import type { Analysis, GameRecord } from '../shared/types';
import { Board, type Arrow } from './Board';
import { gamesSaved } from './game';
import { outcome, when } from './History';
import { MoveList } from './MoveList';

/** Rechnet Stellung für Stellung und merkt sich jedes Ergebnis, damit es beim nächsten Öffnen sofort da ist. */
function useEvals(g: GameRecord) {
  const [evals, setEvals] = useState<Record<number, Analysis>>({}), [failed, setFailed] = useState(false), [run, setRun] = useState(0);
  useEffect(() => {
    if (!g.result) return;
    let live = true;
    (async () => {
      await gamesSaved();
      // Direkt nach der Partie kennt der Datensatz seine Nummer vielleicht noch nicht
      const id = g.id ?? (await window.api.listGames()).find(x => x.startedAt === g.startedAt)?.id ?? null;
      const all: Record<number, Analysis> = id === null ? {} : await window.api.getEvals(id);
      if (live) setEvals({ ...all });
      for (let i = 0; live && i <= g.moves.length; i++) {
        if (all[i]) continue;
        const ending = i === g.moves.length ? replay(g.moves).ending : null;
        const a = ending ? endedEval(ending) : await window.api.analyse(g.moves.slice(0, i), false);
        all[i] = a;
        if (id !== null) await window.api.saveEval(id, i, a);
        if (live) setEvals({ ...all });
      }
    })().catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [g, run]);
  return { evals, failed, retry: () => { setFailed(false); setRun(run + 1); } };
}

const number = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'}`;

function Curve({ game: g, evals, sans, review, ply, onPick }: { game: GameRecord; evals: Record<number, Analysis>; sans: string[]; review: Result; ply: number; onPick(p: number): void }) {
  const total = g.moves.length, [hover, setHover] = useState<number | null>(null), sign = g.playerColor === 'white' ? 1 : -1;
  const pts: number[] = [];
  for (let i = 0; i <= total && evals[i]; i++) pts.push(winChance(evals[i].cp * sign));
  const x = (i: number) => (i / Math.max(1, total)) * 100, at = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(total, Math.round(((e.clientX - r.left) / r.width) * total)));
  };
  const path = pts.map((y, i) => `${i ? 'L' : 'M'}${x(i)} ${100 - y}`).join(''), show = hover !== null && hover < pts.length ? hover : null;
  return <div>
    <div className="curvehead"><strong>Deine Gewinnchance</strong><span className="soft"><i className="dot" />dein Fehler</span></div>
    <div className="curve" role="img" aria-label="Verlauf deiner Gewinnchance. Die Bewertung jedes Zugs steht auch in der Zugliste." onPointerMove={e => setHover(at(e))} onPointerLeave={() => setHover(null)} onClick={() => hover !== null && onPick(hover)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line className="mid" x1="0" x2="100" y1="50" y2="50" />
        {pts.length > 1 && <><path className="area" d={`${path}L${x(pts.length - 1)} 100L0 100Z`} /><path className="line" d={path} /></>}
      </svg>
      <span className="half">50 %</span>
      <span className="now" style={{ left: `${x(ply)}%` }} />
      {show !== null && <span className="cross" style={{ left: `${x(show)}%` }} />}
      {review.moments.filter(m => m.mine).map(m => <span key={m.ply} className="dot" style={{ left: `${x(m.ply)}%`, top: `${100 - pts[m.ply]}%` }} />)}
      {show !== null && <span className="tip" style={{ left: `${Math.max(16, Math.min(84, x(show)))}%` }}><b>{Math.round(pts[show])} %</b> {show ? `nach ${number(show)} ${sans[show - 1]}` : 'am Anfang'}</span>}
    </div>
  </div>;
}

function Explain({ move, bot, better, onBetter }: { move: ReviewedMove; bot: string; better: boolean; onBetter(b: boolean): void }) {
  const v = VERDICTS[move.verdict], serious = move.mine && move.flaw;
  return <div className={`panel coach${serious ? ' warn' : ''}`} aria-live="polite">
    <h2>{number(move.ply)} {move.san}: {v.label} {v.mark}</h2>
    <p>{move.text || (move.mine ? 'Dein Zug' : `Zug von ${bot}`)}{move.verdict === 'gut' ? '' : move.text ? '' : '.'}</p>
    {move.better && <><p style={{ marginTop: 8 }}>Besser war <strong>{move.betterSan}</strong>{move.betterLine.length > 1 && `, danach zum Beispiel ${move.betterLine.slice(1).join(', ')}`}.</p>
      <div className="btns" style={{ marginTop: 16 }}><button className="b p" onClick={() => onBetter(!better)}>{better ? 'Gespielten Zug zeigen' : 'Besseren Zug zeigen'}</button></div></>}
  </div>;
}

export function Review({ game: g, kept, onDone }: { game: GameRecord; /** Fehler, die zur Wiederholung kommen */ kept: number; onDone(): void }) {
  const total = g.moves.length, bot = botById(g.opponentId).name;
  const [ply, setPly] = useState(total), [better, setBetter] = useState(false), [flip, setFlip] = useState(false);
  const { evals, failed, retry } = useEvals(g);
  const review = useMemo(() => reviewGame(g.moves, evals, g.playerColor, bot), [g, evals, bot]);
  const sans = useMemo(() => replay(g.moves).sans, [g]);
  const move = review.moves[ply - 1] as ReviewedMove | undefined, showBetter = better && !!move?.better, shown = showBetter ? ply - 1 : ply;
  const snap = useMemo(() => replay(g.moves.slice(0, shown)), [g, shown]);
  const to = (n: number) => { setPly(Math.max(0, Math.min(total, n))); setBetter(false); };
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') to(ply - 1); if (e.key === 'ArrowRight') to(ply + 1); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [ply, total]);

  const side = (g.playerColor === 'white') !== flip ? 'white' : 'black', done = review.moves.length === total;
  useEffect(() => { if (done && g.result) onDone(); }, [done]);
  const moment = review.moments.find(m => m.ply > ply) ?? review.moments[0], last = !review.moments.some(m => m.ply > ply);
  const arrows: Arrow[] = showBetter ? [{ uci: move!.better!, kind: 'best' }] : move?.flaw && evals[ply]?.best ? [{ uci: evals[ply].best!, kind: 'threat' }] : [];
  const share = evals[shown] ? winChance(evals[shown].cp) : 50;
  const verdicts = Object.fromEntries(review.moves.map(m => [m.ply, m.verdict]));
  const row = (name: string, s: Result['you']) => <tr><th scope="row">{name}</th><td><strong>{s.accuracy === null ? '–' : `${s.accuracy} %`}</strong></td><td>{s.ungenau}</td><td>{s.fehler}</td><td>{s.patzer}</td></tr>;

  return <div className="split">
    <div><div className="player"><strong>Du gegen {bot === 'Coach' ? 'den Coach' : bot}</strong><span className="soft">{outcome(g)}, {when(g.startedAt)}</span></div>
      <div className={`evalrow${g.result ? '' : ' noeval'}`}>
        <div className={`eval${side === 'black' ? ' flip' : ''}`} role="img" aria-label={`Gewinnchance Weiß ${Math.round(share)} Prozent`}><span style={{ height: `${share}%` }} /></div>
        <Board snap={snap} orientation={side} arrows={arrows} />
      </div></div>
    <div className="side">
      <div className="btns"><button className="b" disabled={!ply} onClick={() => to(0)}>Anfang</button><button className="b" disabled={!ply} onClick={() => to(ply - 1)}>Zurück</button><button className="b" disabled={ply === total} onClick={() => to(ply + 1)}>Weiter</button><button className="b" disabled={ply === total} onClick={() => to(total)}>Ende</button><button className="b" onClick={() => setFlip(!flip)}>Brett drehen</button></div>
      {failed && <div className="panel coach warn" role="alert"><h2>Stockfish antwortet nicht</h2><div className="btns" style={{ marginTop: 12 }}><button className="b p" onClick={retry}>Nochmal versuchen</button></div></div>}
      {g.result && !failed && !done && <div className="panel"><h2>Ich werte deine Partie aus …</h2><progress value={review.moves.length} max={total} aria-label="Fortschritt der Auswertung" /></div>}
      {!!review.moments.length && <button className="b p" onClick={() => to(moment.ply)}>{last ? 'Zum ersten wichtigen Moment' : 'Nächster wichtiger Moment'}</button>}
      {kept > 0 && <p className="soft" role="status">{kept === 1 ? 'Ein großer Fehler aus dieser Partie kommt' : `${kept} große Fehler aus dieser Partie kommen`} zur Wiederholung.</p>}
      {done && !review.moments.length && <div className="panel coach"><h2>Keine großen Fehler</h2><p>Weder du noch dein Gegner habt in dieser Partie gepatzt.</p></div>}
      {move && <Explain move={move} bot={bot === 'Coach' ? 'deinem Coach' : bot} better={showBetter} onBetter={setBetter} />}
      {g.result && <div className="panel stats"><Curve game={g} evals={evals} sans={sans} review={review} ply={ply} onPick={to} />
        <table><thead><tr><td /><th scope="col">Genauigkeit</th><th scope="col">Ungenau</th><th scope="col">Fehler</th><th scope="col">Patzer</th></tr></thead><tbody>{row('Du', review.you)}{row(bot, review.bot)}</tbody></table>
        {done && review.pattern && <p>{review.pattern}</p>}</div>}
      <div className="panel"><MoveList sans={sans} current={ply} verdicts={verdicts} onPick={to} /></div>
    </div>
  </div>;
}
