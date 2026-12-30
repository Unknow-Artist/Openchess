import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { PieceKey } from '../core/bots';
import { Piece } from './pieces';

export interface TrailStep { kind: string; title: string; done: boolean }
export interface TrailChapter { title: string; piece: PieceKey; rank: string; second?: boolean; steps: TrailStep[] }

// Der Weg schlängelt sich über acht Felder je Kapitel
const DX = 76, DY = 50, lane = (i: number) => { const m = i % 8; return (m < 5 ? m : 8 - m) - 2; }, ypos = (i: number) => 56 + i * DY + (i >> 3) * 56;
const INK = '#2B1509', rh = (x: number, y: number) => `M${x} ${y - 9}l18 9-18 9-18-9Z`;

const Tile = () => <svg viewBox="0 0 120 92" aria-hidden="true"><path className="edge" d="M60 24 108 52 60 80 12 52Z" strokeWidth="12" strokeLinejoin="round" /><path className="face" d="M60 10 108 38 60 66 12 38Z" strokeWidth="12" strokeLinejoin="round" /></svg>;
const BoardDeco = () => {
  const pc = (k: PieceKey, x: number, y: number, fill: string) => <Piece kind={k} x={x - 20} y={y - 36} width="40" height="40" fill={fill} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />;
  return <svg viewBox="0 0 176 112" aria-hidden="true"><path d="M88 100 16 64v9l72 36 72-36v-9Z" fill={INK} />
    {Array.from({ length: 16 }, (_, i) => <path key={i} d={rh(88 + ((i % 4) - (i >> 2)) * 18, 37 + ((i % 4) + (i >> 2)) * 9)} fill={((i % 4) + (i >> 2)) % 2 ? 'var(--sq-d)' : 'var(--sq-l)'} />)}
    {pc('q', 88, 37, '#7C4A2A')}{pc('n', 52, 64, '#fff')}{pc('p', 106, 82, '#fff')}</svg>;
};
const ClockDeco = () => <svg viewBox="0 0 176 112" aria-hidden="true"><rect x="42" y="14" width="26" height="12" rx="5" fill="var(--coral)" /><rect x="108" y="22" width="26" height="8" rx="4" fill="var(--coral)" /><rect x="16" y="26" width="144" height="76" rx="18" fill={INK} /><rect x="16" y="26" width="144" height="68" rx="18" fill="var(--blue)" /><g fill="#fff"><circle cx="55" cy="60" r="25" /><circle cx="121" cy="60" r="25" /></g><path d="M55 60V43M55 60l11 7M121 60V43M121 60l-12-7" stroke={INK} strokeWidth="5" strokeLinecap="round" fill="none" /></svg>;

/** Ein Bauteil für Rätsel und später für den Lernweg. */
export function PawnTrail({ kind, title, intro, word, chapters, current, selected, onSelect, picked, extra }: {
  kind: 'puzzle' | 'learn'; title: string; intro: string; word: string; chapters: TrailChapter[]; current: number; selected: number;
  onSelect(i: number): void; picked: ReactNode; extra?: ReactNode;
}) {
  const [list, setList] = useState(false), map = useRef<HTMLDivElement>(null);
  const steps = chapters.flatMap(c => c.steps), n = steps.length, done = steps.filter(s => s.done).length;
  useLayoutEffect(() => { const m = map.current; if (m) m.scrollTop = m.scrollHeight - ypos(selected) - m.clientHeight / 2 - 60; }, [list]);
  const nextGoal = chapters.find(c => c.steps.some(s => !s.done));

  return <div className={`k-${kind}`}>
    <div className="trailhead"><div className="head"><h1>{title}</h1><p className="soft">{intro}</p></div>
      <div className="btns choice"><button className="b" aria-pressed={!list} onClick={() => setList(false)}>Weg</button><button className="b" aria-pressed={list} onClick={() => setList(true)}>Liste</button></div></div>
    <div className="trailpage"><div>
      {!list && <div className="map" ref={map}><div className="world" style={{ height: ypos(n - 1) + 190 }}>
        <svg className="floor" aria-hidden="true"><defs><pattern id={`fl-${kind}`} width="152" height="100" patternUnits="userSpaceOnUse"><path d="M76 0l76 50-76 50L0 50Z" fill="currentColor" /></pattern></defs><rect width="100%" height="100%" fill={`url(#fl-${kind})`} /></svg>
        {chapters.map((c, j) => <div key={c.title}>
          <div className={`sign${current < j * 8 ? ' later' : ''}`} style={{ left: 'calc(50% + 200px)', bottom: ypos(j * 8) - 30 }}><div className="statue"><Piece kind={c.piece} /></div><h2>{c.title}</h2><span className="soft small">{word} {j * 8 + 1} bis {j * 8 + 8}</span></div>
          <div className="deco" style={{ left: 'calc(50% - 200px)', bottom: ypos(j * 8 + 4) - 34 }}>{j % 2 ? <ClockDeco /> : <BoardDeco />}</div>
        </div>)}
        {steps.map((s, i) => {
          const goal = i % 8 === 7, cur = i === current, fig: PieceKey | null = cur ? 'p' : goal ? chapters[i >> 3].piece : null;
          return <button key={i} className={`step${cur ? ' cur' : s.done ? ' done' : ''}${goal ? ' goal' : ''}`} aria-pressed={i === selected} aria-label={`${word} ${i + 1}, ${s.title}${cur ? ', hier bist du' : s.done ? ', geschafft' : ''}`}
            style={{ left: `calc(50% + ${lane(i) * DX}px)`, bottom: ypos(i), zIndex: n - i }} onClick={() => onSelect(i)}><Tile />{fig ? <span className="stand"><Piece kind={fig} /></span> : <b>{i + 1}</b>}</button>;
        })}
      </div></div>}
      {list && <div className="list">{chapters.map((c, j) => <div className="unit" key={c.title}><div><h2>{c.title}</h2><p className="soft">{c.steps.filter(s => s.done).length} von {c.steps.length} geschafft</p></div>
        <div className="path">{c.steps.map((s, k) => { const i = j * 8 + k; return <button key={i} aria-pressed={i === selected} className={i === current ? 'now' : ''} onClick={() => onSelect(i)}><span>{i + 1}</span><span className="soft">{s.kind}</span><span>{s.title}</span><span className={s.done ? 'good' : ''}>{s.done ? '✓' : i === current ? 'Weiter' : ''}</span></button>; })}</div></div>)}</div>}
    </div>
    <div className="side"><div className="panel picked" aria-live="polite">{picked}</div>
      <div className="panel prog"><h2>{done} von {n} geschafft</h2><div className="meter"><span style={{ width: `${(done / n) * 100}%` }} /></div>
        <div className="ranks">{chapters.map(c => <span key={c.title} className={c.steps.every(s => s.done) ? 'got' : ''}><span><Piece kind={c.piece} /></span>{c.rank}{c.second && ' 2'}</span>)}</div>
        <p className="soft small" style={{ marginTop: 14 }}>{nextGoal ? `Noch ${nextGoal.steps.filter(s => !s.done).length} bis ${nextGoal.second ? 'dein zweiter Bauer' : 'dein Bauer'} umgewandelt wird: ${nextGoal.rank}` : 'Alle Umwandlungen geschafft'}</p></div>
      {extra}</div></div>
  </div>;
}
