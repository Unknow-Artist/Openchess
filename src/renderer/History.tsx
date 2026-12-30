import { useEffect, useMemo, useState } from 'react';
import { botById } from '../core/bots';
import { replay } from '../core/rules';
import type { GameRecord } from '../shared/types';
import { Board } from './Board';
import { gamesSaved } from './game';

export const outcome = (g: GameRecord) => (!g.result ? 'Läuft noch' : g.result === '1/2-1/2' ? 'Remis' : (g.result === '1-0') === (g.playerColor === 'white') ? 'Sieg' : 'Niederlage');
export const when = (iso: string) => new Date(iso).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function Row({ g, onOpen, onResume }: { g: GameRecord; onOpen(): void; onResume(): void }) {
  const bot = botById(g.opponentId), o = outcome(g), snap = useMemo(() => replay(g.moves), [g]), n = Math.ceil(g.moves.length / 2);
  return <div className="game"><Board snap={snap} orientation={g.playerColor} mini />
    <div><h2>{bot.name}{bot.elo ? `, ${bot.elo} Elo` : ''}</h2>
      <p><strong className={o === 'Sieg' ? 'good' : o === 'Niederlage' ? 'bad' : ''}>{o}</strong>{g.result ? ` durch ${g.endReason}` : ''} nach {n} {n === 1 ? 'Zug' : 'Zügen'}</p>
      <p className="soft">{when(g.startedAt)}, du hattest {g.playerColor === 'white' ? 'Weiß' : 'Schwarz'}</p></div>
    <div className="btns">{!g.result && <button className="b p" onClick={onResume}>Fortsetzen</button>}<button className={g.result ? 'b p' : 'b'} onClick={onOpen}>{g.result ? 'Analysieren' : 'Ansehen'}</button></div></div>;
}

export function History({ onPlay, onOpen, onResume }: { onPlay(): void; onOpen(g: GameRecord): void; onResume(g: GameRecord): void }) {
  const [games, setGames] = useState<GameRecord[] | null>(null), [filter, setFilter] = useState(''), [error, setError] = useState(false);
  useEffect(() => { gamesSaved().then(() => window.api.listGames()).then(setGames).catch(() => setError(true)); }, []);
  const list = games?.filter(g => !filter || outcome(g) === filter);
  return <>
    <div className="head"><h1>Zuletzt gespielt</h1></div>
    {error && <p role="alert">Die Partien konnten nicht geladen werden.</p>}
    {!!games?.length && <div className="themes">{[['', 'Alle'], ['Sieg', 'Siege'], ['Niederlage', 'Niederlagen'], ['Läuft noch', 'Offen']].map(([f, l]) => <button key={f} className="b" aria-pressed={filter === f} onClick={() => setFilter(f)}>{l}</button>)}</div>}
    {games?.length === 0 && <div className="panel empty"><h2>Noch keine Partien</h2><p className="soft">Sobald du spielst, findest du hier jede Partie wieder.</p><button className="b p" onClick={onPlay}>Gegner wählen</button></div>}
    {!!games?.length && !list?.length && <p className="soft">Hier ist noch nichts dabei.</p>}
    {list?.map(g => <Row key={g.id} g={g} onOpen={() => onOpen(g)} onResume={() => onResume(g)} />)}
  </>;
}
