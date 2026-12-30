import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { botById } from '../core/bots';
import type { Mistake } from '../core/mistakes';
import { endedEval } from '../core/review';
import { replay } from '../core/rules';
import { judge } from '../core/uci';
import { when } from './History';
import { PlayBoard, say } from './LearnStep';
import { play } from './sound';

/** Eine Stellung aus einer eigenen Partie: Finde einen besseren Zug als damals. */
export function OwnMistake({ mistake: x, label, note, onMiss, onSolved, after }: { mistake: Mistake; label: string; note: string | null; onMiss(): void; onSolved(clean: boolean): void; after: ReactNode }) {
  const [tried, setTried] = useState<string | null>(null), [state, setState] = useState<'ask' | 'check' | 'bad' | 'done' | 'error'>('ask');
  const [help, setHelp] = useState<0 | 1 | 2>(0), clean = useRef(true), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const snap = useMemo(() => replay(tried ? [...x.prior, tried] : x.prior), [x, tried]), done = state === 'done', mine = !tried && !done;
  const bot = botById(x.opponentId).name, name = bot === 'Coach' ? 'den Coach' : bot;
  const miss = () => { if (clean.current) { clean.current = false; onMiss(); } };

  const good = async (uci: string) => {
    if (uci === x.best) return true;
    if (uci === x.played) return false;
    const moves = [...x.prior, uci], { ending } = replay(moves), white = x.color === 'white';
    const first = judge(x.cp, (ending ? endedEval(ending) : await window.api.analyse(moves, false)).cp, white);
    // Knappe Fälle länger nachrechnen, damit kein guter Zug abgelehnt wird
    return first === 'gut' || (!ending && first !== 'patzer' && judge(x.cp, (await window.api.analyse(moves, false, true)).cp, white) === 'gut');
  };
  const move = async (uci: string) => {
    setTried(uci); setState('check');
    try {
      const ok = await good(uci);
      if (!alive.current) return;
      if (ok) { setState('done'); onSolved(clean.current); return; }
      miss(); setState('bad'); play('wrong'); setTimeout(() => alive.current && setTried(null), 700);
    } catch { if (alive.current) { setState('error'); setTried(null); } }
  };
  const showHelp = () => { miss(); setHelp(help ? 2 : 1); };

  return <div className="split">
    <div><div className="player"><strong>{label}</strong><span className="soft">{mine ? 'Du bist am Zug' : done ? 'Gelöst' : ''}</span></div>
      <PlayBoard snap={snap} side={x.color} mine={mine} onMove={u => void move(u)} arrows={!mine ? [] : help === 2 ? [{ uci: x.best, kind: 'best' }] : [{ uci: x.played, kind: 'threat' }]} /></div>
    <div className="side">
      <div className="head" style={{ margin: 0 }}><p className="soft">Aus deiner Partie gegen {name}, {when(x.startedAt)}</p><h1>Finde einen besseren Zug</h1><p className="soft">Du spielst {x.color === 'white' ? 'Weiß' : 'Schwarz'}. Der Pfeil zeigt, was du damals gespielt hast.</p></div>
      {!done && <div className="panel coach" aria-live="polite"><h2>{x.san} war ein großer Fehler</h2><p>{help ? x.text : 'Was hast du damals übersehen?'}</p></div>}
      {state === 'check' && <div className="panel" aria-live="polite"><h2>Ich prüfe deinen Zug …</h2></div>}
      {state === 'bad' && say(false, 'Das ist es noch nicht', 'Es gibt einen stärkeren Zug. Versuch es noch mal.')}
      {state === 'error' && say(false, 'Stockfish antwortet nicht.', 'Versuch den Zug noch einmal.')}
      {done && <div className="panel" aria-live="polite"><h2 className="good">Gelöst!</h2><p>Damals: {x.san}. {x.text}</p>
        <p className="soft">{tried === x.best ? 'Das ist auch der Zug von Stockfish' : `Dein Zug ist gut. Stockfish spielt ${x.bestSan}`}{x.line.length > 1 ? `, danach zum Beispiel ${x.line.slice(1).join(', ')}` : ''}.</p>{note && <p className="again">{note}</p>}</div>}
      {!done && <div className="btns"><button className="b" disabled={!mine || help === 2} onClick={showHelp}>{help ? 'Zug zeigen' : 'Hinweis geben'}</button></div>}
      {after}
    </div>
  </div>;
}
