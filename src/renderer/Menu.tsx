import { useState, type ReactNode } from 'react';
import { Piece } from './pieces';

const QUIPS = ['Hier darfst du ungestraft Damen opfern. Meistens sogar aus Versehen.', 'Der König macht kleine Schritte und lässt alle anderen arbeiten.', 'Bauern gehen nie zurück. Du darfst es, wenn du willst.', 'Der Springer zieht um die Ecke, weil geradeaus jeder kann.', 'Matt in drei Zügen. Die Frage ist nur, für wen.', 'Rochade: der einzige Umzug, bei dem der Turm mithilft.'];
let next = Math.floor(Math.random() * QUIPS.length);

function Entry({ title, text, onClick, children }: { title: string; text: string; onClick(): void; children?: ReactNode }) {
  return <li><h2><button className="hit" onClick={onClick}>{title}</button></h2><span className="txt">{text}</span>{children}</li>;
}

export function Menu({ due, onReview, theme, onTheme, sound, onSound, onPlay, onCoach, onHistory, onProgress, onLearn, learnText, onPuzzles, puzzleText, onTactics, tacticText }: { /** Fällige Wiederholungen */ due: number; onReview(): void; onLearn(): void; learnText: string; onTactics(): void; tacticText: string; onPuzzles(): void; puzzleText: string; theme: string; sound: boolean; onSound(): void; onCoach(): void; onTheme(): void; onPlay(time?: string): void; onHistory(): void; onProgress(): void }) {
  const [quip] = useState(() => QUIPS[next++ % QUIPS.length]);
  return <div className="menu"><div className="choose">
    <h1>Openchess</h1><p className="quip">{quip}</p>
    {due > 0 && <button className="duebar" onClick={onReview}><strong>{due === 1 ? '1 Aufgabe wartet' : `${due} Aufgaben warten`} auf die Wiederholung</strong><span>Jetzt üben →</span></button>}
    <nav aria-label="Hauptmenü"><ul className="entries">
      <Entry title="Gegen Bots" text="400 Elo bis unschlagbar" onClick={() => onPlay()}>
        <div className="quick" role="group" aria-label="Schnellwahl Bedenkzeit">
          {[['0', 'Ohne Uhr'], ['3+2', '3 + 2'], ['10+0', '10 Min'], ['15+10', '15 + 10']].map(([t, l]) => <button key={t} onClick={() => onPlay(t)}>{l}</button>)}
        </div>
      </Entry>
      <Entry title="Mit dem Coach" text="Tipps und eine zweite Chance" onClick={onCoach} />
      <Entry title="Rätsel" text={puzzleText} onClick={onPuzzles} />
      <Entry title="Taktik" text={tacticText} onClick={onTactics} />
      <Entry title="Lernen" text={learnText} onClick={onLearn} />
      <Entry title="Zuletzt gespielt" text="Alle Partien" onClick={onHistory} />
      <Entry title="Fortschritt" text="Stärke und Fehler" onClick={onProgress} />
    </ul></nav>
    <div className="prefs"><button className="theme" onClick={onTheme}>{theme === 'dark' ? 'Hell anzeigen' : 'Dunkel anzeigen'}</button><button className="theme" onClick={onSound}>{sound ? 'Töne ausschalten' : 'Töne einschalten'}</button></div>
  </div><div className="monarch"><Piece kind="k" wood={theme === 'dark' ? 'light' : 'dark'} viewBox="8 2 29 39" /></div></div>;
}
