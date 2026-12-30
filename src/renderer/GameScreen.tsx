import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { botById, isCoach } from '../core/bots';
import { sanOf, tipFor } from '../core/coach';
import type { GoalState } from '../core/learn';
import { isPromotion, other, replay } from '../core/rules';
import { VERDICTS, winChance } from '../core/uci';
import type { Color, GameRecord } from '../shared/types';
import { Board, type Arrow } from './Board';
import { timeLeft, useGame } from './game';
import { MoveList } from './MoveList';
import { Promotion } from './Promotion';

const clockText = (ms: number) => { const s = Math.ceil(ms / 1000); return ms < 10000 ? (ms / 1000).toFixed(1).replace('.', ',') : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function Clock({ color }: { color: Color }) {
  const s = useGame(), [, tick] = useState(0);
  useEffect(() => { if (s.since === null) return; const t = setInterval(() => tick(x => x + 1), 100); return () => clearInterval(t); }, [s.since]);
  const ms = timeLeft(s, color);
  if (ms === null) return null;
  return <span className={`clock${s.since !== null && s.snap.turn === color ? ' run' : ''}${ms < 10000 ? ' low' : ''}`}>{clockText(ms)}</span>;
}

export interface Quest { title: string; about: string; state: GoalState; finish: ReactNode }
export function GameScreen({ onAgain, onReplay, quest }: { quest?: Quest; onAgain(): void; onReplay(g: GameRecord): void }) {
  const s = useGame(), g = s.game;
  const [promo, setPromo] = useState<[string, string] | null>(null), [ask, setAsk] = useState(false), [flip, setFlip] = useState(false);
  const mine = !!g && !g.result && s.snap.turn === g.playerColor;
  useEffect(() => { if (!mine) setPromo(null); }, [mine]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAsk(false);
      if (e.ctrlKey && e.key === 'z') { e.preventDefault(); s.undo(); }
      else if (e.key === 'f' && !e.ctrlKey) setFlip(x => !x);
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [s.undo]);
  const tip = useMemo(() => { const a = g && s.evals[g.moves.length]; return a && g && !g.result && s.snap.turn === g.playerColor ? tipFor(s.snap.pos, a) : null; }, [s.snap, s.evals]);
  if (!g) return null;

  const coach = isCoach(g.opponentId);
  const has = (h: GameRecord['helps'][number]) => g.helps.includes(h);
  const bot = botById(g.opponentId), n = g.moves.length, now = s.evals[n], shown = now ?? s.evals[n - 1];
  const side = flip ? other(g.playerColor) : g.playerColor;
  const arrows: Arrow[] = [];
  if (mine && now) {
    if (has('threat') && now.threat) arrows.push({ uci: now.threat, kind: 'threat' });
    if (now.best && (has('best') || s.hintLevel === 2)) arrows.push({ uci: now.best, kind: 'best' });
  }
  if (s.chance && now?.best) arrows.push({ uci: now.best, kind: 'threat' });
  // Dein letzter Zug: am Zug liegt er zwei Halbzüge zurück
  // Solange der Coach prüft, bleibt sein Urteil verborgen. Sonst verrät es den besseren Zug oder ist voreilig.
  const verdicts = coach && s.thinking && !s.chance ? Object.fromEntries(Object.entries(s.verdicts).filter(([k]) => Number(k) !== n)) as typeof s.verdicts : s.verdicts;
  const myPly = n - (s.snap.turn === g.playerColor ? 1 : 0), mineJudged = coach && !s.chance ? verdicts[myPly] : undefined, better = s.evals[myPly - 1]?.best;
  // Das letzte Urteil bleibt stehen, bis das nächste da ist
  const judged = has('feedback') ? (verdicts[n] ? n : verdicts[n - 1] ? n - 1 : 0) : 0, verdict = judged ? VERDICTS[verdicts[judged]] : null;
  const last = s.snap.lastMove?.[1], mark = has('feedback') && verdicts[n] && VERDICTS[verdicts[n]].mark;
  const col = last ? 'abcdefgh'.indexOf(last[0]) : 0, row = last ? 8 - +last[1] : 0;
  const whiteShare = g.result && s.snap.ending ? (g.result === '1-0' ? 100 : g.result === '0-1' ? 0 : 50) : shown ? winChance(shown.cp) : 50;
  const won = g.result === '1/2-1/2' ? null : (g.result === '1-0') === (g.playerColor === 'white');
  const canUndo = n >= (mine ? 2 : 1) && !(g.playerColor === 'black' && n < 2);

  const bar = (c: Color) => <div className="player">
    {c === g.playerColor ? <strong>Du</strong> : <strong className={s.thinking && !s.chance ? 'think' : ''}>{bot.name}</strong>}
    <span className="soft">{c === g.playerColor ? (mine ? 'Du bist am Zug' : '') : bot.elo ? `${bot.elo} Elo` : 'Volle Stärke'}</span><Clock color={c} />
  </div>;

  return <div className="split">
    <div>
      {bar(other(side))}
      <div className={`evalrow${has('eval') ? '' : ' noeval'}`}>
        <div className={`eval${side === 'black' ? ' flip' : ''}`} role="img" aria-label={`Gewinnchance Weiß ${Math.round(whiteShare)} Prozent`}><span style={{ height: `${whiteShare}%` }} /></div>
        <Board snap={s.snap} orientation={side} movable={mine ? g.playerColor : undefined} arrows={arrows} hint={mine && s.hintLevel === 1 ? now?.best?.slice(0, 2) : null}
          onMove={(from, to) => (isPromotion(s.snap.pos, from, to) ? setPromo([from, to]) : s.move(from + to))}>
          {mark && <span className={`mark ${verdicts[n]}`} style={{ left: `${(side === 'white' ? col + 1 : 8 - col) * 12.5}%`, top: `${(side === 'white' ? row : 7 - row) * 12.5}%` }}>{mark}</span>}
          {promo && <Promotion color={g.playerColor} onPick={k => { setPromo(null); if (k) s.move(promo[0] + promo[1] + k); }} />}
        </Board>
      </div>
      {bar(side)}
    </div>
    <div className="side">
      {s.error && <div className="panel coach warn" role="alert"><h2>{s.error}</h2><div className="btns" style={{ marginTop: 12 }}><button className="b p" onClick={s.retry}>Nochmal versuchen</button></div></div>}
      {quest && (quest.state === 'done' ? quest.finish : <div className={`panel coach${quest.state === 'failed' ? ' warn' : ''}`} aria-live="polite"><p>Dein Ziel</p><h2>{quest.title}</h2>{quest.state === 'open' && <p>{quest.about}</p>}{quest.state === 'failed' && <><p>Diesmal hat es nicht geklappt.</p><div className="btns" style={{ marginTop: 12 }}><button className="b p" onClick={onAgain}>Nochmal versuchen</button></div></>}</div>)}
      {g.result && <div className="panel" aria-live="polite">
        <h2 className={won === null ? '' : won ? 'good' : 'bad'}>{won === null ? 'Remis' : won ? 'Du hast gewonnen' : `${bot.name} hat gewonnen`}</h2>
        <p className="soft" style={{ marginBottom: 16 }}>Durch {g.endReason}. Die Partie ist unter „Zuletzt gespielt“ gespeichert.</p>
        <div className="btns">{!quest && <button className="b p" onClick={onAgain}>Neue Partie</button>}{n > 0 && <button className="b" onClick={() => onReplay(g)}>Partie analysieren</button>}</div>
      </div>}
      {has('chat') && s.chat && <div className="chat" aria-live="polite">{s.chat}</div>}
      {verdict && !coach && <div className="panel coach"><h2>{s.snap.sans[judged - 1]}: {verdict.label} {verdict.mark}</h2><p>{(judged % 2 === 1) === (g.playerColor === 'white') ? 'Dein Zug' : `Zug von ${bot.name}`}</p></div>}
      {coach && s.chance && <div className="panel coach warn" role="alert"><h2>{s.chance.title}</h2><p>{s.chance.text}</p>
        <div className="btns" style={{ marginTop: 16 }}><button className="b p" onClick={s.undo}>Zweite Chance nutzen</button><button className="b" onClick={s.playAnyway}>Trotzdem spielen</button></div></div>}
      {coach && !s.chance && !g.result && <div className="panel coach" aria-live="polite"><h2>{s.checking ? 'Moment, das rechne ich genauer nach …' : !mine ? 'Ich schaue mir deinen Zug an …' : tip?.title ?? 'Ich sehe mir die Stellung an …'}</h2>{mine && tip && <p>{tip.text}</p>}
        <div className="btns" style={{ marginTop: 16 }}><button className="b p" disabled={!mine || !tip || s.hintLevel === 2} onClick={() => { s.hint(); s.hint(); }}>Zug zeigen</button></div></div>}
      {mineJudged && <div className="panel"><h2>Dein Zug {s.snap.sans[myPly - 1]}: {VERDICTS[mineJudged].label}</h2>{mineJudged !== 'gut' && better && <p className="soft">Besser war {sanOf(replay(g.moves.slice(0, myPly - 1)).pos, better)}.</p>}</div>}
      {!coach && has('hints') && !g.result && <div className="panel coach"><h2>{!mine ? 'Gleich bist du dran' : s.hintLevel === 0 ? 'Brauchst du einen Tipp?' : !now?.best ? 'Ich überlege noch …' : s.hintLevel === 1 ? 'Diese Figur kann etwas Gutes tun' : 'Dieser Zug ist stark'}</h2>
        <button className="b p" style={{ marginTop: 12 }} disabled={!mine || s.hintLevel === 2} onClick={s.hint}>{s.hintLevel === 0 ? 'Hinweis geben' : 'Zug zeigen'}</button></div>}
      <div className="panel"><MoveList sans={s.snap.sans} current={n} verdicts={has('feedback') ? verdicts : undefined} /></div>
      <div className="btns">
        {has('undo') && !g.result && <button className="b" disabled={!canUndo} onClick={s.undo}>Zug zurück</button>}
        <button className="b" onClick={() => setFlip(!flip)}>Brett drehen</button>
        {!g.result && <button className="b" onClick={() => setAsk(true)}>Aufgeben</button>}
      </div>
    </div>
    {ask && !g.result && <div className="modal" role="dialog" aria-modal="true" aria-label="Aufgeben?"><div className="panel"><h2>Wirklich aufgeben?</h2><p className="soft">{bot.name} gewinnt dann diese Partie.</p>
      <div className="btns"><button className="b p" autoFocus onClick={() => setAsk(false)}>Weiterspielen</button><button className="b" onClick={() => { setAsk(false); s.resign(); }}>Aufgeben</button></div></div></div>}
  </div>;
}
