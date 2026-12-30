import { useState } from 'react';
import type { PieceKey } from '../core/bots';
import { Piece } from './pieces';

const QUIPS = ['Hier darfst du ungestraft Damen opfern. Meistens sogar aus Versehen.', 'Der König macht kleine Schritte und lässt alle anderen arbeiten.', 'Bauern gehen nie zurück. Du darfst es, wenn du willst.', 'Der Springer zieht um die Ecke, weil geradeaus jeder kann.', 'Matt in drei Zügen. Die Frage ist nur, für wen.', 'Rochade: der einzige Umzug, bei dem der Turm mithilft.'];
let next = Math.floor(Math.random() * QUIPS.length);

function Tile({ kind, title, text, piece, onClick }: { kind: string; title: string; text: string; piece: PieceKey; onClick?: () => void }) {
  return <button className={`tile t-${kind}`} disabled={!onClick} onClick={onClick}>
    <h2>{title}</h2><span className="txt">{onClick ? text : 'Kommt bald'}</span><span className="art"><Piece kind={piece} /></span>
  </button>;
}

export function Menu({ due, onReview, theme, onTheme, sound, onSound, onPlay, onCoach, onHistory, onProgress, onLearn, learnText, onPuzzles, puzzleText, onTactics, tacticText }: { /** Fällige Wiederholungen */ due: number; onReview(): void; onLearn(): void; learnText: string; onTactics(): void; tacticText: string; onPuzzles(): void; puzzleText: string; theme: string; sound: boolean; onSound(): void; onCoach(): void; onTheme(): void; onPlay(time?: string): void; onHistory(): void; onProgress(): void }) {
  const [quip] = useState(() => QUIPS[next++ % QUIPS.length]);
  return <div className="menu">
    <div className="intro"><h1>Openchess</h1><p className="quip">{quip}</p></div>
    {due > 0 && <button className="duebar" onClick={onReview}><strong>{due === 1 ? '1 Aufgabe wartet' : `${due} Aufgaben warten`} auf die Wiederholung</strong><span>Jetzt üben →</span></button>}
    <nav className="tabs" aria-label="Hauptmenü">
      <div className="tile t-bots">
        <h2><button className="hit" onClick={() => onPlay()}>Gegen Bots</button></h2>
        <span className="txt">Sieben Gegner, von 400 Elo bis unschlagbar</span><span className="art"><Piece kind="k" /></span>
        <div className="quick" role="group" aria-label="Schnellwahl Bedenkzeit">
          {[['0', 'Ohne Uhr'], ['3+2', '3 + 2'], ['10+0', '10 Min'], ['15+10', '15 + 10']].map(([t, l]) => <button key={t} onClick={() => onPlay(t)}>{l}</button>)}
        </div>
      </div>
      <Tile kind="coach" title="Mit dem Coach" text="Tipps bei jedem Zug und eine zweite Chance" piece="p" onClick={onCoach} />
      <Tile kind="raetselwahl" title="Rätsel" text={puzzleText} piece="q" onClick={onPuzzles} />
      <Tile kind="taktik" title="Taktik" text={tacticText} piece="n" onClick={onTactics} />
      <Tile kind="lernen" title="Lernen" text={learnText} piece="b" onClick={onLearn} />
      <Tile kind="zuletzt" title="Zuletzt gespielt" text="Alle Partien" piece="r" onClick={onHistory} />
      <Tile kind="fortschritt" title="Fortschritt" text="Stärke und Fehler" piece="k" onClick={onProgress} />
    </nav>
    <div className="prefs"><button className="theme" onClick={onTheme}>{theme === 'dark' ? 'Hell anzeigen' : 'Dunkel anzeigen'}</button><button className="theme" onClick={onSound}>{sound ? 'Töne ausschalten' : 'Töne einschalten'}</button></div>
  </div>;
}
