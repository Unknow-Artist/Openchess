import { useEffect, useMemo, useState, type PointerEvent } from 'react';
import { botById } from '../core/bots';
import { progress, toJudge, type Practice } from '../core/progress';
import { reviewGame, type Review } from '../core/review';
import type { GameRecord } from '../shared/types';
import { gamesSaved } from './game';
import { outcome } from './History';
import { evaluate } from './mine';

const day = (g: GameRecord) => new Date(g.startedAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const against = (g: GameRecord) => { const n = botById(g.opponentId).name; return n === 'Coach' ? 'den Coach' : n; };
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

function Trend({ points, lo, hi, unit = '', name }: { points: { game: GameRecord; value: number }[]; lo: number; hi: number; unit?: string; name: string }) {
  const [hover, setHover] = useState<number | null>(null), n = points.length;
  if (n < 2) return <p className="soft">Ab zwei Partien siehst du hier den Verlauf.</p>;
  const x = (i: number) => (i / (n - 1)) * 100, y = (v: number) => 100 - ((v - lo) / (hi - lo)) * 100;
  const at = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))))); };
  const p = hover === null ? null : points[hover];
  return <div className="trendbox"><div className="ticks" aria-hidden="true"><span>{hi}{unit}</span><span>{lo}{unit}</span></div>
    <div className="curve trend" role="img" aria-label={`${name}: von ${points[0].value}${unit} auf ${points[n - 1].value}${unit} in ${n} Partien. Alle Werte stehen unten in der Tabelle.`} onPointerMove={at} onPointerLeave={() => setHover(null)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line className="mid" x1="0" x2="100" y1="0" y2="0" /><line className="mid" x1="0" x2="100" y1="100" y2="100" />
        <path className="line" d={points.map((q, i) => `${i ? 'L' : 'M'}${x(i)} ${y(q.value)}`).join('')} /></svg>
      {hover !== null && <span className="cross" style={{ left: `${x(hover)}%` }} />}
      <span className="dot" style={{ left: `${x(hover ?? n - 1)}%`, top: `${y((p ?? points[n - 1]).value)}%` }} />
      {p && <span className="tip" style={{ left: `${Math.max(24, Math.min(76, x(hover!)))}%` }}><b>{p.value}{unit}</b> gegen {against(p.game)}, {day(p.game)}</span>}
    </div></div>;
}

export function ProgressScreen({ onPlay, onPractice }: { onPlay(): void; onPractice(p: Practice): void }) {
  const [games, setGames] = useState<GameRecord[] | null>(null), [reviews, setReviews] = useState<ReadonlyMap<number, Review>>(new Map()), [failed, setFailed] = useState(false), [run, setRun] = useState(0);
  useEffect(() => {
    let live = true; setFailed(false);
    (async () => {
      await gamesSaved();
      const all = await window.api.listGames();
      if (!live) return;
      setGames(all);
      const add = (g: GameRecord, evals: Parameters<typeof reviewGame>[1]) => { const r = reviewGame(g.moves, evals, g.playerColor, botById(g.opponentId).name); setReviews(old => new Map(old).set(g.id!, r)); };
      const open: [GameRecord, Parameters<typeof reviewGame>[1]][] = [];
      // Erst alles zeigen, was schon ausgewertet ist, dann den Rest rechnen
      for (const g of toJudge(all)) {
        const evals = await window.api.getEvals(g.id!);
        if (!live) return;
        if (Object.keys(evals).length > g.moves.length) add(g, evals); else open.push([g, evals]);
      }
      for (const [g, evals] of open) { if (!(await evaluate(g, evals, () => live))) return; add(g, evals); }
    })().catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [run]);
  const p = useMemo(() => games && progress(games, reviews), [games, reviews]);
  if (failed && !games) return <><div className="head"><h1>Fortschritt</h1></div><p role="alert">Deine Partien konnten nicht geladen werden.</p></>;
  if (!games || !p) return null;
  const total = toJudge(games).length, left = total - p.judged, elo = p.elo.at(-1)?.value, top = p.flaws[0], max = top?.count ?? 1;
  if (!total) return <><div className="head"><h1>Fortschritt</h1></div><div className="panel empty"><h2>Noch nichts zu zeigen</h2><p className="soft">Spiel eine Partie mit mindestens fünf Zügen zu Ende. Danach siehst du hier, wie du dich entwickelst.</p><button className="b p" onClick={onPlay}>Gegner wählen</button></div></>;
  const values = p.elo.map(e => e.value), lowest = Math.min(...p.accuracy.map(a => a.value));
  const accuracy = new Map(p.accuracy.map(a => [a.game.id, a.value]));
  return <>
    <div className="head"><h1>Fortschritt</h1></div>
    {failed ? <div className="panel coach warn" role="alert"><h2>Stockfish antwortet nicht</h2><div className="btns" style={{ marginTop: 12 }}><button className="b p" onClick={() => setRun(run + 1)}>Nochmal versuchen</button></div></div>
      : left > 0 && <div className="panel" role="status"><h2>{left === 1 ? 'Ich werte noch eine Partie aus …' : `Ich werte noch ${left} Partien aus …`}</h2><progress value={p.judged} max={total} aria-label="Fortschritt der Auswertung" /></div>}
    <div className="overview">
      <section className="panel" aria-labelledby="p-elo"><h2 id="p-elo">Spielstärke</h2>
        {elo === undefined ? <p className="soft">Spiel eine Partie gegen einen Bot. Partien mit dem Coach zählen hier nicht, weil er dir hilft.</p>
          : <><p className="big">{elo} <span>Elo</span></p><p className="soft">Grob geschätzt aus {p.elo.length} {p.elo.length === 1 ? 'Partie' : 'Partien'} gegen Bots: {p.wins} {p.wins === 1 ? 'Sieg' : 'Siege'}, {p.draws} Remis, {p.losses} {p.losses === 1 ? 'Niederlage' : 'Niederlagen'}</p>
            <Trend name="Spielstärke" points={p.elo} lo={Math.floor((Math.min(...values) - 30) / 100) * 100} hi={Math.ceil((Math.max(...values) + 30) / 100) * 100} /></>}</section>
      <section className="panel" aria-labelledby="p-acc"><h2 id="p-acc">Genauigkeit</h2>
        {p.mean === null ? <p className="soft">{left ? 'Kommt, sobald eine Partie ausgewertet ist.' : 'Spiel eine Partie gegen einen Bot. Partien mit dem Coach zählen hier nicht, weil er dir hilft.'}</p>
          : <><p className="big">{p.mean} <span>%</span></p><p className="soft">{p.accuracy.length === 1 ? 'Aus einer Partie' : `Schnitt deiner letzten ${Math.min(5, p.accuracy.length)} Partien gegen Bots`}{p.change !== null && `, ${signed(p.change)} Punkte zu den fünf davor`}</p>
            <Trend name="Genauigkeit" unit=" %" points={p.accuracy} lo={Math.max(0, Math.floor((lowest - 5) / 10) * 10)} hi={100} /></>}</section>
      <section className="panel wide" aria-labelledby="p-flaw"><h2 id="p-flaw">Deine häufigsten Fehler</h2>
        <p className="soft">{p.judged ? `Fehler und Patzer aus ${p.judged === 1 ? 'einer Partie' : `deinen letzten ${p.judged} Partien`}, auch mit dem Coach` : 'Kommt, sobald eine Partie ausgewertet ist.'}</p>
        {!!p.judged && !top && <p style={{ marginTop: 14 }}>{p.other ? 'Bisher ist kein Muster zu erkennen.' : 'Keine groben Fehler. Stark!'}</p>}
        {top && <ul className="bars">{p.flaws.slice(0, 6).map(f => <li key={f.group.title}><span>{f.group.title}</span><span className="bar"><i style={{ width: `${(f.count / max) * 100}%` }} /></span><strong>{f.count}</strong></li>)}</ul>}
        {top && p.other > 0 && <p className="soft">Dazu {p.other} {p.other === 1 ? 'Fehler' : 'Fehler'} ohne klares Muster.</p>}</section>
      {top && <section className="panel coach wide"><h2>Daran arbeitest du am besten: {top.group.title}</h2><p>{top.group.tip}</p>
        {top.group.practice && <div className="btns" style={{ marginTop: 16 }}><button className="b p" onClick={() => onPractice(top.group.practice!)}>Jetzt üben</button></div>}</section>}
    </div>
    {!!p.elo.length && <details className="panel numbers"><summary>Alle Zahlen als Tabelle</summary><div className="stats"><table><thead><tr><th scope="col">Partie</th><th scope="col">Ergebnis</th><th scope="col">Elo danach</th><th scope="col">Genauigkeit</th></tr></thead>
      <tbody>{[...p.elo].reverse().map(({ game: g, value }) => <tr key={g.id}><th scope="row">{day(g)} gegen {against(g)}</th><td>{outcome(g)}</td><td>{value}</td><td>{accuracy.has(g.id) ? `${accuracy.get(g.id)} %` : '–'}</td></tr>)}</tbody></table></div></details>}
  </>;
}
