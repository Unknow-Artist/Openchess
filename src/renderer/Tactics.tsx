import { useMemo, useState } from 'react';
import { PER_LEVEL, TACTIC_LEVELS, tacticCount } from '../core/puzzles';
import { replay } from '../core/rules';
import { MOTIFS, type Motif } from '../core/tactics';
import { Board } from './Board';
import type { PuzzleRun } from './PuzzleScreen';

// Nach dem Üben wieder beim selben Motiv landen
let last = 0;

function Levels({ motif, solved, onRun }: { motif: number; solved: ReadonlySet<string>; onRun(r: PuzzleRun): void }) {
  const counts = TACTIC_LEVELS.map((_, l) => tacticCount(motif, l, solved)), next = counts.findIndex(c => c < PER_LEVEL);
  return <div className="panel"><ul className="rows">{TACTIC_LEVELS.map((name, l) => <li key={name}><div><h2>{name}</h2><p className="soft">{counts[l]} von {PER_LEVEL} gelöst</p></div>
    <button className={`b${l === next ? ' p' : ''}`} aria-label={`${name} ${counts[l] === PER_LEVEL ? 'wiederholen' : 'üben'}`} onClick={() => onRun({ kind: 'tactic', motif, level: l })}>{counts[l] === PER_LEVEL ? 'Wiederholen' : 'Üben'}</button></li>)}</ul></div>;
}

function Lesson({ motif: m, children }: { motif: Motif; children: React.ReactNode }) {
  const [n, setN] = useState(0), step = m.demo[n], end = n === m.demo.length - 1;
  const snap = useMemo(() => replay(m.demo.slice(1, n + 1).map(s => s.move!), m.fen), [m, n]);
  return <div className="split lesson"><Board snap={snap} orientation="white" marks={step.marks} arrows={(step.arrows ?? []).map(uci => ({ uci, kind: 'best' as const }))} />
    <div className="side">
      <div className="panel coach" aria-live="polite"><p>{m.name}, Schritt {n + 1} von {m.demo.length}</p><h2>{m.idea}</h2><p>{step.text}</p>
        <div className="btns" style={{ marginTop: 16 }}><button className="b p" onClick={() => setN(end ? 0 : n + 1)}>{end ? 'Nochmal ansehen' : n ? 'Weiter' : 'Zeig mir den Zug'}</button>{n > 0 && !end && <button className="b" onClick={() => setN(n - 1)}>Zurück</button>}</div></div>
      {children}
      <div className="panel"><h2>So erkennst du es</h2><ul className="clues">{m.clues.map(c => <li key={c}>{c}</li>)}</ul></div>
    </div></div>;
}

export function Tactics({ solved, onRun }: { solved: ReadonlySet<string>; onRun(r: PuzzleRun): void }) {
  const [sel, setSel] = useState(last), pick = (i: number) => { last = i; setSel(i); }, mixed = sel === MOTIFS.length;
  const full = (i: number) => TACTIC_LEVELS.every((_, l) => tacticCount(i, l, solved) === PER_LEVEL);
  return <>
    <div className="head"><h1>Taktik</h1><p className="soft">Wähle ein Motiv. Erst siehst du die Idee, dann übst du sie in echten Stellungen.</p></div>
    <div className="themes">{[...MOTIFS.map(m => m.name), 'Gemischt'].map((name, i) => <button key={name} className="b" aria-pressed={i === sel} onClick={() => pick(i)}>{name}{full(i) ? ' ✓' : ''}</button>)}</div>
    {mixed ? <div className="mixed"><div className="panel coach"><h2>Welches Motiv ist es?</h2><p>In einer echten Partie sagt dir niemand, dass gerade eine Gabel möglich ist. Hier kommen alle sechs Motive durcheinander.</p><p style={{ marginTop: 8 }}>Prüfe zuerst Schachs, dann Schlagzüge, dann Drohungen.</p></div><Levels motif={sel} solved={solved} onRun={onRun} /></div>
      : <Lesson key={sel} motif={MOTIFS[sel]}><Levels motif={sel} solved={solved} onRun={onRun} /></Lesson>}
  </>;
}
