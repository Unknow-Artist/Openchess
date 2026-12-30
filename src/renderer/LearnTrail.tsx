import { useState } from 'react';
import { currentLearn, LEARN, LEARN_STEPS } from '../core/learn';
import { PawnTrail } from './PawnTrail';

export function LearnTrail({ learned, start, onRun }: { learned: ReadonlySet<string>; start?: number; onRun(i: number): void }) {
  const current = currentLearn(learned), [sel, setSel] = useState(start ?? Math.min(current, LEARN_STEPS.length - 1)), s = LEARN_STEPS[sel];
  return <PawnTrail kind="learn" title="Lernweg" intro="Lektionen, Rätsel und Partien gemischt. Springen darfst du jederzeit." word="Schritt" current={current} selected={sel} onSelect={setSel}
    chapters={LEARN.map(c => ({ ...c, steps: c.steps.map(x => ({ kind: x.kind, title: x.title, done: learned.has(x.id) })) }))}
    picked={<><p className="soft">Schritt {sel + 1}, {s.kind}</p><h2>{s.title}</h2><p style={{ marginBottom: 18 }}>{s.about}</p>
      <button className="b" onClick={() => onRun(sel)}>{learned.has(s.id) ? 'Wiederholen' : sel === current ? 'Starten' : 'Hierher springen'}</button></>} />;
}
