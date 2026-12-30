import { useEffect, useRef } from 'react';
import { VERDICTS, type Verdict } from '../core/uci';

export function MoveList({ sans, current, verdicts, onPick }: { sans: string[]; current: number; verdicts?: Record<number, Verdict>; onPick?: (ply: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const c = box.current?.querySelector<HTMLElement>('.cur'); if (c && box.current) box.current.scrollTop = c.offsetTop - box.current.offsetTop - 90; }, [current, sans.length]);
  if (!sans.length) return <p className="soft">Noch kein Zug gespielt.</p>;
  return <div className="moves" ref={box}>{sans.flatMap((san, i) => {
    const mark = verdicts?.[i + 1] && VERDICTS[verdicts[i + 1]].mark, inner = <>{san}{mark && <small>{mark}</small>}</>, cls = current === i + 1 ? 'cur' : undefined;
    const cell = onPick ? <button key={i} className={cls} onClick={() => onPick(i + 1)}>{inner}</button> : <span key={i} className={cls}>{inner}</span>;
    return i % 2 ? [cell] : [<span className="n" key={'n' + i}>{i / 2 + 1}</span>, cell];
  })}</div>;
}
