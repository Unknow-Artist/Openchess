import { useId, useLayoutEffect, useRef, type CSSProperties } from 'react';

export interface Prefs { sound: boolean; effects: boolean; music: boolean; volume: number; musicVolume: number; theme: string }
interface Props { prefs: Prefs; /** Läuft gerade eine Partie mit Uhr? */ clock: boolean; onChange(p: Partial<Prefs>): void; /** Regler losgelassen: ein Ton zur Probe */ onTry(): void; onClose(): void }

const Switch = ({ title, text, on, onClick }: { title: string; text: string; on: boolean; onClick(): void }) =>
  <button className="switch" role="switch" aria-checked={on} aria-label={title} onClick={onClick}><span><strong>{title}</strong><span className="soft">{text}</span></span><i aria-hidden="true" /></button>;

function Slider({ title, value, off, onChange, onTry }: { title: string; value: number; off?: boolean; onChange(v: number): void; onTry?(): void }) {
  const id = useId(), text = value ? `${value} %` : 'Stumm';
  return <div className="volume"><label htmlFor={id}><strong>{title}</strong></label><output htmlFor={id}>{text}</output>
    <input id={id} type="range" min="0" max="100" step="5" disabled={off} aria-valuetext={text} style={{ '--v': `${value}%` } as CSSProperties} value={value}
      onChange={e => onChange(+e.target.value)} onPointerUp={onTry} onKeyUp={e => { if (/^(Arrow|Page|Home|End)/.test(e.key)) onTry?.(); }} /></div>;
}

export const Gear = ({ onClick }: { onClick(): void }) => <button className="gear" aria-label="Einstellungen" title="Einstellungen" onClick={onClick}>
  <svg viewBox="0 0 24 24" aria-hidden="true"><path fillRule="evenodd" strokeLinejoin="round" d="M9.84 4.19L10.17 1.36L13.83 1.36L14.16 4.19L15.99 4.95L18.23 3.18L20.82 5.77L19.05 8.01L19.81 9.84L22.64 10.17L22.64 13.83L19.81 14.16L19.05 15.99L20.82 18.23L18.23 20.82L15.99 19.05L14.16 19.81L13.83 22.64L10.17 22.64L9.84 19.81L8.01 19.05L5.77 20.82L3.18 18.23L4.95 15.99L4.19 14.16L1.36 13.83L1.36 10.17L4.19 9.84L4.95 8.01L3.18 5.77L5.77 3.18L8.01 4.95ZM12 8.4a3.6 3.6 0 1 0 0 7.2a3.6 3.6 0 1 0 0-7.2Z" /></svg></button>;

/** Liegt als Fenster über der Seite, damit eine laufende Partie offen bleibt. */
export function Settings({ prefs: { sound, effects, music, volume, musicVolume, theme }, clock, onChange, onTry, onClose }: Props) {
  const el = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => { const d = el.current!; d.showModal(); return () => d.close(); }, []);
  // Tasten bleiben im Fenster, sonst blättern oder drehen sie dahinter das Brett
  return <dialog ref={el} className="settings" aria-labelledby="set-title" onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); onClose(); }} onClose={onClose} onClick={e => { if (e.target === el.current) onClose(); }}>
    <div className="sheet">
      <h2 id="set-title">Einstellungen</h2>
      {clock && <p className="soft">Deine Uhr läuft weiter.</p>}
      <Switch title="Töne" text="Ziehen, Schlagen und Schach" on={sound} onClick={() => onChange({ sound: !sound })} />
      <Switch title="Soundeffekte" text="Gelöst, falsch, gewonnen und verloren" on={effects} onClick={() => onChange({ effects: !effects })} />
      <Switch title="Musik" text="Ruhiges Klavier im Hintergrund" on={music} onClick={() => onChange({ music: !music })} />
      <Slider title="Musik-Lautstärke" value={musicVolume} off={!music} onChange={v => onChange({ musicVolume: v })} />
      <Slider title="Lautstärke gesamt" value={volume} onChange={v => onChange({ volume: v })} onTry={onTry} />
      <Switch title="Dunkles Design" text="Nussbaum statt Ahorn" on={theme === 'dark'} onClick={() => onChange({ theme: theme === 'dark' ? 'light' : 'dark' })} />
      <button className="b p" onClick={onClose}>Fertig</button>
    </div>
  </dialog>;
}
