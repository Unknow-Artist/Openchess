import { Chessground } from '@lichess-org/chessground';
import type { Api as Ground } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Snapshot } from '../core/rules';
import { soundFor, soundOf } from '../core/sound';
import type { Color } from '../shared/types';
import { play } from './sound';

export interface Arrow { uci: string; kind: 'best' | 'threat' }
interface Props {
  snap: Snapshot; orientation: Color; movable?: Color; arrows?: Arrow[]; hint?: string | null; marks?: string[]; mini?: boolean;
  onMove?: (from: string, to: string) => void; children?: ReactNode;
}
const brush = (key: string, color: string) => ({ key, color, opacity: 0.95, lineWidth: 11 });
const still = matchMedia('(prefers-reduced-motion: reduce)');

export function Board({ snap, orientation, movable, arrows = [], hint, marks, mini, onMove, children }: Props) {
  const el = useRef<HTMLDivElement>(null), cg = useRef<Ground | null>(null), move = useRef(onMove);
  move.current = onMove;
  // Beim eigenen Zug sofort klingen, nicht erst, wenn die Seite neu gezeichnet ist
  const heard = useRef(snap), early = useRef<string | null>(null);
  const sound = (a: string, b: string) => {
    const s = mini ? null : soundOf(heard.current, a, b);
    if (s && s.fen !== early.current) { play(s.kind); early.current = s.fen; }
  };
  const drop = (a: string, b: string) => { sound(a, b); move.current?.(a, b); };

  const config = (): Config => ({
    fen: snap.fen, orientation, turnColor: snap.turn, check: snap.check,
    lastMove: (snap.lastMove as Key[] | null) ?? undefined,
    coordinates: !mini, viewOnly: !!mini,
    animation: { enabled: !still.matches, duration: 180 },
    highlight: { lastMove: true, check: true, custom: new Map([...(hint ? [hint] : []), ...(marks ?? [])].map(k => [k as Key, 'hint'])) },
    movable: { free: false, color: movable, dests: movable && snap.turn === movable ? (snap.dests as Map<Key, Key[]>) : new Map(), showDests: true, events: { after: drop } },
    premovable: { enabled: false },
    draggable: { showGhost: true },
    drawable: {
      enabled: !mini,
      autoShapes: arrows.map(a => ({ orig: a.uci.slice(0, 2) as Key, dest: a.uci.slice(2, 4) as Key, brush: a.kind })),
      brushes: { best: brush('b', '#F5B820'), threat: brush('t', '#D63C1E'), green: brush('g', '#6E9A3C'), red: brush('r', '#EC9068'), blue: brush('u', '#7A4522'), yellow: brush('y', '#F5B820') } as never,
    },
  });

  useEffect(() => {
    const g = (cg.current = Chessground(el.current!, config()));
    const ro = new ResizeObserver(() => g.redrawAll());
    ro.observe(el.current!);
    // Das Brett meldet einen Zug erst einen Moment später. Für den Ton schauen wir direkt nach dem Loslassen oder Klicken selbst nach.
    const look = () => { const m = g.state.lastMove, old = heard.current.lastMove; if (g.state.movable.color && m?.length === 2 && (m[0] !== old?.[0] || m[1] !== old?.[1])) sound(m[0], m[1]); };
    const kinds = mini ? [] : ['mouseup', 'mousedown', 'touchend', 'touchstart'];
    kinds.forEach(k => addEventListener(k, look));
    return () => { kinds.forEach(k => removeEventListener(k, look)); ro.disconnect(); g.destroy(); cg.current = null; };
  }, []);
  useEffect(() => { cg.current?.set(config()); });
  useLayoutEffect(() => {
    const kind = mini || early.current === snap.fen ? null : soundFor(heard.current, snap);
    heard.current = snap; early.current = null;
    if (kind) play(kind);
  }, [snap]);

  return <div className={mini ? 'board mini' : 'board'}><div ref={el} className="cg-wrap" />{children}</div>;
}
