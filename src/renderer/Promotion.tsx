import { useEffect } from 'react';
import type { PieceKey } from '../core/bots';
import type { Color } from '../shared/types';
import { Piece } from './pieces';

export function Promotion({ color, onPick }: { color: Color; onPick(k: PieceKey | null): void }) {
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onPick(null); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); });
  return <div className="promo" role="dialog" aria-label="Umwandlung wählen" onClick={() => onPick(null)}><div>
    {(['q', 'r', 'b', 'n'] as PieceKey[]).map((k, i) => <button key={k} autoFocus={!i} className={color} aria-label={['Dame', 'Turm', 'Läufer', 'Springer'][i]} onClick={e => { e.stopPropagation(); onPick(k); }}><Piece kind={k} wood={color === 'white' ? 'light' : 'dark'} /></button>)}
  </div></div>;
}
