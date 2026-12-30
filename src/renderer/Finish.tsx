import { LEARN, LEARN_STEPS } from '../core/learn';
import type { PieceKey } from '../core/bots';
import { Piece } from './pieces';

export const Promoted = ({ piece, rank, second }: { piece: PieceKey; rank: string; second?: boolean }) => <div className="panel coach promoted" aria-live="polite"><span><Piece kind={piece} wood="light" /></span><div><h2>Umwandlung!</h2><p>Dein {second && 'zweiter '}Bauer ist jetzt {piece === 'q' ? 'eine' : 'ein'} {rank}.</p></div></div>;

/** Abschluss eines Schritts auf dem Lernweg. */
export function Finish({ step, learned, promote, text, onBack }: { step: number; learned: ReadonlySet<string>; /** War der Schritt vorher noch offen? */ promote: boolean; text?: string; onBack(): void }) {
  const c = LEARN[step >> 3], all = c.steps.every(s => learned.has(s.id));
  return <>{promote && all ? <Promoted piece={c.piece} rank={c.rank} second={c.second} /> : <div className="panel coach" aria-live="polite"><h2>Geschafft: {LEARN_STEPS[step].title}</h2>{text && <p>{text}</p>}</div>}
    <div className="btns"><button className="b p" autoFocus onClick={onBack}>Weiter auf dem Weg</button></div></>;
}
