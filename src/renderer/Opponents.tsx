import { useEffect, useState } from 'react';
import { BOTS, botById, coachId, estimateElo, STRENGTHS, type Strength } from '../core/bots';
import type { HelpKey } from '../shared/types';
import { gamesSaved, type GameOptions } from './game';
import { Piece } from './pieces';

export const timeLabel = (t: string) => { const [m, i] = t.split('+'); return t === '0' ? 'Ohne Uhr' : +i ? `${m} + ${i}` : `${m} Min`; };
const TIMES: [string, string[]][] = [['Bullet', ['1+0', '1+1', '2+1']], ['Blitz', ['3+2', '5+0', '5+5']], ['Schnell', ['10+0', '10+5', '15+10']], ['', ['20+0', '30+0', '60+0']]];
const HELPS: [HelpKey, string][] = [['chat', 'Bot redet mit'], ['eval', 'Bewertungsbalken'], ['threat', 'Pfeile für Drohungen'], ['best', 'Pfeile für gute Züge'], ['feedback', 'Urteil nach jedem Zug'], ['hints', 'Hinweise auf Knopfdruck'], ['undo', 'Züge zurücknehmen']];
const PRESETS: [string, HelpKey[]][] = [['Standard', ['chat', 'hints', 'undo']], ['Alles an', HELPS.map(h => h[0])], ['Ernst', []]];

export function Opponents({ options: o, onChange, onStart }: { options: GameOptions; onChange(o: Partial<GameOptions>): void; onStart(opponentId: string): void }) {
  const bot = botById(o.opponentId), [elo, setElo] = useState(700);
  useEffect(() => { gamesSaved().then(() => window.api.listGames()).then(g => setElo(estimateElo(g.reverse()))).catch(() => {}); }, []);
  const coach = coachId(o.strength, elo);
  const preset = PRESETS.find(([, p]) => p.length === o.helps.length && p.every(x => o.helps.includes(x)))?.[0];
  const time = (t: string, cls?: string) => <button key={t} className={cls} aria-pressed={o.time === t} onClick={() => onChange({ time: t })}>{timeLabel(t)}</button>;
  return <>
    <div className="head"><h1>Mit wem möchtest du spielen?</h1><p className="soft">Der Coach hilft dir bei jedem Zug. Die sieben Bots wollen gewinnen.</p></div>
    <div className="pick">
      <div id="foes"><button className="foe coachfoe" aria-pressed={o.coach} onClick={() => onChange({ coach: true })}>
        <span className="glyph"><Piece kind="p" wood="dark" viewBox="9 2 27 38" preserveAspectRatio="xMinYMax meet" /></span><span><h2>Coach</h2><span className="soft">Spielt mit dir und erklärt</span></span><span className="elo">Lernen</span></button>
      {BOTS.map(b => <button key={b.id} className="foe" aria-pressed={!o.coach && b.id === bot.id} onClick={() => onChange({ coach: false, opponentId: b.id })}>
        <span className="glyph"><Piece kind={b.piece} wood="light" viewBox="9 2 27 38" preserveAspectRatio="xMinYMax meet" /></span><span><h2>{b.name}</h2><span className="soft">{b.tag}</span></span><span className="elo">{b.elo ?? 'Max.'}</span>
      </button>)}</div>
      <div className="panel side" style={{ position: 'sticky', top: 24 }}>
        <div aria-live="polite">{o.coach ? <><h2>Coach</h2><ul className="checks"><li>Ein Tipp vor jedem deiner Züge</li><li>Züge zurücknehmen, so oft du willst</li><li>Zweite Chance bei großen Fehlern</li></ul></> : <><h2>{bot.name}, {bot.elo ? `${bot.elo < 1320 ? 'ca. ' : ''}${bot.elo} Elo` : 'Maximum'}</h2><p className="soft">{bot.about}</p></>}</div>
        <fieldset><legend>Deine Farbe</legend><div className="colors">
          <button aria-pressed={o.color === 'white'} onClick={() => onChange({ color: 'white' })}><span className="ic w"><Piece kind="k" wood="light" /></span>Weiß</button>
          <button aria-pressed={o.color === 'random'} onClick={() => onChange({ color: 'random' })}><span className="ic q" aria-hidden="true">?</span>Zufall</button>
          <button aria-pressed={o.color === 'black'} onClick={() => onChange({ color: 'black' })}><span className="ic k"><Piece kind="k" wood="dark" /></span>Schwarz</button>
        </div></fieldset>
        {o.coach ? <fieldset><legend>So stark spielt der Coach, gerade ca. {botById(coach).elo} Elo</legend><div className="btns choice">{(Object.keys(STRENGTHS) as Strength[]).map(s => <button key={s} className="b" aria-pressed={o.strength === s} onClick={() => onChange({ strength: s })}>{STRENGTHS[s].label}</button>)}</div></fieldset> : <>
        <details className="opt" name="cfg"><summary>Bedenkzeit<span className="val">{timeLabel(o.time)}</span></summary>
          <div className="in times">{time('0', 'all')}{TIMES.map(([cat, ts]) => [<span className="cat" key={'c' + cat}>{cat}</span>, ...ts.map(t => time(t))])}</div></details>
        <details className="opt" name="cfg"><summary>Hilfen<span className="val">{preset ?? 'Eigene Auswahl'}</span></summary>
          <div className="in"><div className="preset">{PRESETS.map(([n, p]) => <button key={n} aria-pressed={preset === n} onClick={() => onChange({ helps: p })}>{n}</button>)}</div>
            {HELPS.map(([k, l]) => <button key={k} className="sw" role="switch" aria-checked={o.helps.includes(k)} onClick={() => onChange({ helps: o.helps.includes(k) ? o.helps.filter(x => x !== k) : [...o.helps, k] })}>{l}</button>)}</div></details></>}
        <button className="b p" id="fight" onClick={() => onStart(o.coach ? coach : bot.id)}>{o.coach ? 'Coach-Partie starten' : `${bot.name} herausfordern`}</button>
      </div>
    </div>
  </>;
}
