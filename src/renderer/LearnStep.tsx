import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { botById, type PieceKey } from '../core/bots';
import type { Flaw } from '../core/coach';
import { LEARN_STEPS, pageStart, playoutGoal, TAPS, type Page, type Playout, type Question } from '../core/learn';
import { endedEval, reviewGame, type ReviewedMove } from '../core/review';
import { isPromotion, replay, standardUci, type Snapshot } from '../core/rules';
import { judge } from '../core/uci';
import type { Analysis, Color, GameRecord } from '../shared/types';
import { Board, type Arrow } from './Board';
import { Promotion } from './Promotion';
import { play } from './sound';

interface Base { title: string; kind: string; onDone(): void; finish: ReactNode; done: boolean }
export const say = (good: boolean, title: string, text?: string) => <div className="panel" aria-live="polite"><h2 className={good ? 'good' : 'bad'}>{title}</h2>{text && <p>{text}</p>}</div>;

/** Brett, auf dem du ziehst. Umwandlungen fragen nach der Figur. */
export function PlayBoard({ snap, side, mine, arrows, marks, hint, onMove, children }: { snap: Snapshot; side: Color; mine: boolean; arrows?: Arrow[]; marks?: string[]; hint?: string | null; onMove(uci: string): void; children?: ReactNode }) {
  const [promo, setPromo] = useState<[string, string] | null>(null);
  return <Board snap={snap} orientation={side} movable={mine ? side : undefined} arrows={arrows} marks={marks} hint={hint}
    onMove={(a, b) => (isPromotion(snap.pos, a, b) ? setPromo([a, b]) : onMove(standardUci(snap.pos, a + b)))}>
    {promo && <Promotion color={side} onPick={(k: PieceKey | null) => { const [a, b] = promo; setPromo(null); if (k) onMove(a + b + k); }} />}{children}
  </Board>;
}
const Head = ({ kind, title, text }: { kind: string; title: string; text?: string }) => <div className="head" style={{ margin: 0 }}><p className="soft">{kind}</p><h1 className="steptitle">{title}</h1>{text && <p className="soft">{text}</p>}</div>;
const Bar = ({ left, right }: { left: string; right?: string }) => <div className="player"><strong>{left}</strong><span className="soft">{right}</span></div>;

function Lesson({ pages, title, kind, onDone, finish, done }: Base & { pages: Page[] }) {
  const [i, setI] = useState(0), p = pages[i], st = useMemo(() => pageStart(pages, i), [pages, i]);
  // played: Züge auf dieser Seite, zuerst deiner, dann die Antwort
  const [played, setPlayed] = useState<string[]>([]), [bad, setBad] = useState<string | null>(null), [tried, setTried] = useState<string | null>(null), [help, setHelp] = useState(0);
  const snap = useMemo(() => replay([...st.moves, ...played, ...(tried ? [tried] : [])], st.fen), [st, played, tried]);
  const side = useMemo(() => replay(st.moves, st.fen).turn, [st]);
  const ok = played.length > 0, mine = !!p.move && !ok && !tried;
  const show = (k: number) => { setI(k); setPlayed([]); setBad(null); setTried(null); setHelp(0); };
  useEffect(() => { if (tried) { const t = setTimeout(() => setTried(null), 800); return () => clearTimeout(t); } }, [tried]);
  useEffect(() => { if (played.length === 1 && p.reply && played[0] === p.move![0]) { const t = setTimeout(() => setPlayed([played[0], p.reply!]), 600); return () => clearTimeout(t); } }, [played]);
  const move = (uci: string) => { if (!mine) return; if (p.move!.includes(uci)) { setPlayed([uci]); setBad(null); play('right'); } else { play('wrong'); setTried(uci); setBad(p.wrong?.[uci] ?? 'Das ist hier nicht gesucht. Versuch es noch mal.'); } };
  const last = i === pages.length - 1, ready = !p.move || ok;
  return <div className="split"><div><Bar left={`Seite ${i + 1} von ${pages.length}`} right={mine ? 'Du bist am Zug' : ''} />
    <PlayBoard key={i} snap={snap} side={side} mine={mine} marks={ok || tried ? [] : p.marks} hint={help === 1 && mine ? p.move![0].slice(0, 2) : null} onMove={move}
      arrows={ok || tried ? [] : [...(p.arrows ?? []).map(uci => ({ uci, kind: 'threat' as const })), ...(help === 2 ? [{ uci: p.move![0], kind: 'best' as const }] : [])]} /></div>
    <div className="side"><Head kind={kind} title={title} />
      <div className="panel coach" aria-live="polite"><p>{p.text}</p></div>
      {ok && say(true, 'Richtig!', p.good)}{bad && say(false, 'Noch nicht', bad)}
      {done && last && ready ? finish : <div className="btns">
        {ready && <button key={i} className="b p" autoFocus onClick={() => (last ? onDone() : show(i + 1))}>{last ? 'Fertig' : 'Weiter'}</button>}
        {!ready && <button className="b" disabled={!mine || help === 2} onClick={() => setHelp(help + 1)}>{help ? 'Zug zeigen' : 'Hinweis geben'}</button>}
        {i > 0 && <button className="b" onClick={() => show(i - 1)}>Zurück</button>}</div>}
    </div></div>;
}

function Quiz({ questions, title, kind, onDone, finish, done }: Base & { questions: Question[] }) {
  // Falsch beantwortete Fragen kommen am Ende noch einmal
  const [queue, setQueue] = useState(() => questions.map((_, k) => k)), [pick, setPick] = useState<number | null>(null), [over, setOver] = useState(false);
  const q = questions[queue[0]], right = pick === q.right, snap = useMemo(() => replay([], q.fen), [q]);
  const next = () => { const rest = [...queue.slice(1), ...(right ? [] : [queue[0]])]; if (!rest.length) { setOver(true); onDone(); return; } setQueue(rest); setPick(null); };
  const moves: Arrow[] = pick === null ? [] : q.options.flatMap((o, k) => (o.move ? [{ uci: o.move, kind: k === q.right ? 'best' as const : 'threat' as const }] : []));
  return <div className="split"><div><Bar left={queue.length === 1 ? 'Letzte Frage' : `Noch ${queue.length} Fragen`} right={`${snap.turn === 'white' ? 'Weiß' : 'Schwarz'} ist am Zug`} /><Board snap={snap} orientation="white" arrows={moves} /></div>
    <div className="side"><Head kind={kind} title={title} /><div className="panel coach"><h2>{q.ask}</h2>
      <div className="answers">{q.options.map((o, k) => <button key={o.text} className="b" aria-pressed={pick === k} disabled={pick !== null} onClick={() => { setPick(k); play(k === q.right ? 'right' : 'wrong'); }}>{o.text}{pick !== null && k === q.right ? ' ✓' : pick === k ? ' ✗' : ''}</button>)}</div></div>
      {pick !== null && say(right, right ? 'Richtig!' : 'Leider nein', q.why)}
      {done && over ? finish : pick !== null && <div className="btns"><button className="b p" autoFocus onClick={next}>{right && queue.length === 1 ? 'Fertig' : 'Weiter'}</button></div>}
    </div></div>;
}

/** Durchsichtige Felder über dem Brett. */
function Grid({ side, onPick }: { side: Color; onPick(sq: string): void }) {
  const squares = Array.from({ length: 64 }, (_, k) => { const x = k % 8, y = k >> 3; return side === 'white' ? 'abcdefgh'[x] + (8 - y) : 'abcdefgh'[7 - x] + (y + 1); });
  return <div className="squares">{squares.map(s => <button key={s} aria-label={s} onClick={() => onPick(s)} />)}</div>;
}
const EMPTY: Snapshot = { ...replay([]), fen: '8/8/8/8/8/8/8/8 w - - 0 1', dests: new Map() };
const shuffled = () => Array.from({ length: 64 }, (_, k) => 'abcdefgh'[k % 8] + ((k >> 3) + 1)).map(s => [Math.random(), s] as const).sort((a, b) => a[0] - b[0]).slice(0, 10).map(x => x[1]);

function Fields({ title, kind, onDone, finish, done }: Base) {
  const [goals] = useState(shuffled), [n, setN] = useState(0), [miss, setMiss] = useState<string | null>(null), began = useRef(0), [time, setTime] = useState(0), over = n === goals.length;
  const pick = (s: string) => {
    if (over) return;
    if (!began.current) began.current = performance.now();
    if (s !== goals[n]) { play('wrong'); return setMiss(s); }
    setMiss(null); setN(n + 1);
    if (n + 1 === goals.length) { play('right'); setTime(Math.round((performance.now() - began.current) / 1000)); onDone(); }
  };
  return <div className="split"><div><Bar left={over ? 'Alle gefunden' : `Feld ${n + 1} von ${goals.length}`} /><Board snap={EMPTY} orientation="white" marks={n ? [goals[n - 1]] : []}><Grid side="white" onPick={pick} /></Board></div>
    <div className="side"><Head kind={kind} title={title} text="Der Buchstabe steht unten, die Zahl links." />
      {!over && <div className="panel coach" aria-live="polite"><p>Klicke auf</p><h2 className="target">{goals[n]}</h2></div>}
      {miss && say(false, `Das war ${miss}`, `Gesucht ist ${goals[n]}: Linie ${goals[n][0]}, Reihe ${goals[n][1]}.`)}
      {over && say(true, `10 Felder in ${time} Sekunden`)}{over && done && finish}</div></div>;
}

function Taps({ title, kind, onDone, finish, done }: Base) {
  const [n, setN] = useState(0), [state, setState] = useState<'ask' | 'miss' | 'hit'>('ask'), [fen, sq] = TAPS[n], snap = useMemo(() => replay([], fen), [fen]), last = n === TAPS.length - 1;
  const side = snap.turn, from = state === 'hit' ? [...snap.dests].filter(([, to]) => to.includes(sq)).map(([a]) => ({ uci: a + sq, kind: 'best' as const })) : [];
  return <div className="split"><div><Bar left={`Stellung ${n + 1} von ${TAPS.length}`} right={`Du spielst ${side === 'white' ? 'Weiß' : 'Schwarz'}`} /><Board snap={snap} orientation={side} arrows={from} marks={state === 'hit' ? [sq] : []}><Grid side={side} onPick={s => { if (state === 'hit') return; setState(s === sq ? 'hit' : 'miss'); play(s === sq ? 'right' : 'wrong'); }} /></Board></div>
    <div className="side"><Head kind={kind} title={title} /><div className="panel coach"><p>Eine {side === 'white' ? 'schwarze' : 'weiße'} Figur kannst du umsonst schlagen. Klick sie an.</p></div>
      {state === 'miss' && say(false, 'Die nicht', 'Gesucht ist eine Figur, die du schlagen kannst und die niemand deckt.')}
      {state === 'hit' && say(true, 'Gefunden!', 'Du kannst sie schlagen, und niemand schlägt zurück.')}
      {state === 'hit' && (done && last ? finish : <div className="btns"><button key={n} className="b p" autoFocus onClick={() => { if (last) onDone(); else { setN(n + 1); setState('ask'); } }}>{last ? 'Fertig' : 'Weiter'}</button></div>)}</div></div>;
}

function PlayOut({ fen, bot: botId, goal, task, seconds, title, kind, onDone, finish, done }: Base & Playout) {
  const [moves, setMoves] = useState<string[]>([]), [error, setError] = useState(false), [left, setLeft] = useState((seconds ?? 0) * 1000), [run, setRun] = useState(0);
  const snap = useMemo(() => replay(moves, fen), [moves, fen]), bot = botById(botId), timeUp = !!seconds && left <= 0, raw = playoutGoal(goal, snap), state = raw === 'open' && timeUp ? 'failed' : raw;
  const mine = state === 'open' && snap.turn === 'white';
  useEffect(() => { if (state === 'done') { play('win'); onDone(); } else if (state === 'failed') play(snap.ending?.result === '1/2-1/2' ? 'draw' : 'lose'); }, [state]);
  useEffect(() => {
    if (state !== 'open' || snap.turn === 'white') return;
    let live = true; setError(false);
    const began = performance.now();
    window.api.botMove(botId, moves, null, fen).then(async u => {
      await new Promise(r => setTimeout(r, Math.max(0, 450 - (performance.now() - began))));
      if (!live) return;
      if (u) setMoves([...moves, u]); else setError(true);
    }).catch(() => live && setError(true));
    return () => { live = false; void window.api.cancelBot(); };
  }, [moves, run, state]);
  // Die Uhr läuft nur, wenn du am Zug bist
  useEffect(() => {
    if (!seconds || !mine || !moves.length) return;
    let t0 = performance.now();
    const t = setInterval(() => { const now = performance.now(), d = now - t0; t0 = now; setLeft(l => Math.max(0, l - d)); }, 100);
    return () => clearInterval(t);
  }, [mine, moves.length]);
  const again = () => { setMoves([]); setLeft((seconds ?? 0) * 1000); setRun(run + 1); }, s = Math.ceil(left / 1000);
  return <div className="split"><div><div className="player"><strong className={state === 'open' && !mine ? 'think' : ''}>{bot.name}</strong><span className="soft">{mine ? 'Du bist am Zug' : ''}</span>{!!seconds && <span className={`clock${mine && moves.length ? ' run' : ''}${left < 20000 ? ' low' : ''}`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>}</div>
    <PlayBoard key={run} snap={snap} side="white" mine={mine} onMove={u => setMoves([...moves, u])} /></div>
    <div className="side"><Head kind={kind} title={title} /><div className="panel coach"><p>{task}</p></div>
      {error && <div className="panel coach warn" role="alert"><h2>Stockfish antwortet nicht.</h2><div className="btns" style={{ marginTop: 12 }}><button className="b p" onClick={() => setRun(run + 1)}>Nochmal versuchen</button></div></div>}
      {state === 'failed' && say(false, timeUp && raw === 'open' ? 'Zeit abgelaufen' : snap.ending?.result === '1/2-1/2' ? `Remis durch ${snap.ending.reason}` : `${bot.name} hat gewonnen`, 'Versuch es noch mal, das übt am meisten.')}
      {state === 'done' && say(true, goal === 'promote' ? 'Deine Dame ist da!' : 'Matt!')}
      {state === 'done' && done && finish}
      <div className="btns"><button className={`b${state === 'failed' ? ' p' : ''}`} disabled={!moves.length} onClick={again}>Von vorn</button>
        {!seconds && state !== 'done' && <button className="b" disabled={moves.length < 1} onClick={() => setMoves(moves.slice(0, snap.turn === 'white' ? -2 : -1))}>Zug zurück</button>}</div>
    </div></div>;
}

interface Mistake { game: GameRecord; prior: string[]; before: Analysis; m: ReviewedMove }
const TACTIC = new Set<Flaw['kind']>(['fork', 'skewer', 'discovered', 'pin', 'pinnedDefender', 'mated', 'missedMate', 'missedMaterial', 'material']);
/** Sucht deine letzten Fehler. Fehlende Bewertungen werden berechnet und gespeichert. */
async function findMistakes(opening: boolean, tactic: boolean, live: () => boolean, progress: (t: string) => void): Promise<{ games: number; list: Mistake[] }> {
  const games = (await window.api.listGames()).filter(g => g.result && g.moves.length >= 10).slice(0, 5), list: Mistake[] = [];
  for (const [k, g] of games.entries()) {
    const evals = await window.api.getEvals(g.id!), end = opening ? Math.min(20, g.moves.length) : g.moves.length;
    for (let i = 0; i <= end; i++) {
      if (!live()) return { games: 0, list };
      if (evals[i]) continue;
      progress(`Partie ${k + 1} von ${games.length}, Zug ${Math.ceil(i / 2)} von ${Math.ceil(end / 2)}`);
      const ending = i === g.moves.length ? replay(g.moves).ending : null;
      evals[i] = ending ? endedEval(ending) : await window.api.analyse(g.moves.slice(0, i), false);
      await window.api.saveEval(g.id!, i, evals[i]);
    }
    const own = reviewGame(g.moves.slice(0, end), evals, g.playerColor, botById(g.opponentId).name).moments.filter(m => m.mine && m.better && (!tactic || TACTIC.has(m.flaw!.kind)));
    // Schlimmste zuerst, aus jeder Partie höchstens zwei
    for (const m of own.sort((a, b) => +(b.verdict === 'patzer') - +(a.verdict === 'patzer')).slice(0, 2 - list.length)) list.push({ game: g, prior: g.moves.slice(0, m.ply - 1), before: evals[m.ply - 1], m });
    if (list.length === 2) break;
  }
  return { games: games.length, list };
}

function Mistakes({ opening, tactic = false, title, kind, onDone, finish, done, onPlay }: Base & { opening: boolean; tactic?: boolean; onPlay(): void }) {
  const [found, setFound] = useState<{ games: number; list: Mistake[] } | null>(null), [text, setText] = useState(''), [failed, setFailed] = useState(false), [run, setRun] = useState(0), [n, setN] = useState(0);
  useEffect(() => { let on = true; setFailed(false); findMistakes(opening, tactic, () => on, t => on && setText(t)).then(r => on && setFound(r)).catch(() => on && setFailed(true)); return () => { on = false; }; }, [run]);
  const x = found?.list[n];
  if (x) return <Fix key={n} x={x} label={`Fehler ${n + 1} von ${found.list.length}`} title={title} kind={kind} last={n === found.list.length - 1} onNext={() => (n === found.list.length - 1 ? onDone() : setN(n + 1))} finish={done ? finish : null} />;
  return <div className="narrow"><Head kind={kind} title={title} />
    {failed ? <div className="panel coach warn" role="alert"><h2>Stockfish antwortet nicht.</h2><div className="btns" style={{ marginTop: 12 }}><button className="b p" onClick={() => setRun(run + 1)}>Nochmal versuchen</button></div></div>
      : !found ? <div className="panel coach" aria-live="polite"><h2>Ich sehe mir deine Partien an …</h2><p>{text || 'Einen Moment.'}</p></div>
      : done ? finish
      : <><div className="panel coach"><h2>{found.games ? 'Keine groben Fehler gefunden' : 'Noch keine beendete Partie'}</h2><p>{found.games ? `In deinen letzten Partien war hier nichts Schlimmes dabei. Stark!` : 'Spiel zuerst eine Partie zu Ende. Danach findest du hier deine Fehler zum Üben.'}</p></div>
        <div className="btns">{found.games ? <button className="b p" autoFocus onClick={onDone}>Fertig</button> : <><button className="b p" onClick={onPlay}>Partie spielen</button><button className="b" onClick={onDone}>Überspringen</button></>}</div></>}</div>;
}

function Fix({ x, label, title, kind, last, onNext, finish }: { x: Mistake; label: string; title: string; kind: string; last: boolean; onNext(): void; finish: ReactNode }) {
  const [tried, setTried] = useState<string | null>(null), [state, setState] = useState<'ask' | 'check' | 'bad' | 'good' | 'shown' | 'error'>('ask');
  const snap = useMemo(() => replay(tried ? [...x.prior, tried] : x.prior), [tried]), side = x.game.playerColor, over = state === 'good' || state === 'shown';
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const good = () => { play('right'); setState('good'); };
  const move = async (uci: string) => {
    setTried(uci);
    if (uci === x.m.better) return good();
    setState('check');
    try {
      const after = replay([...x.prior, uci]), a = after.ending ? endedEval(after.ending) : await window.api.analyse([...x.prior, uci], false);
      if (!alive.current) return;
      if (judge(x.before.cp, a.cp, side === 'white') === 'gut') return good();
      play('wrong'); setState('bad'); setTimeout(() => alive.current && setTried(null), 700);
    } catch { if (alive.current) { setState('error'); setTried(null); } }
  };
  return <div className="split"><div><Bar left={label} right={`Partie gegen ${botById(x.game.opponentId).name}`} />
    <PlayBoard snap={snap} side={side} mine={!tried && !over} onMove={u => void move(u)} arrows={state === 'shown' ? [{ uci: x.m.better!, kind: 'best' }] : state === 'ask' ? [{ uci: x.game.moves[x.m.ply - 1], kind: 'threat' }] : []} /></div>
    <div className="side"><Head kind={kind} title={title} /><div className="panel coach"><h2>Du hast hier {x.m.san} gespielt</h2><p>{x.m.text}</p><p style={{ marginTop: 8 }}>Finde einen besseren Zug.</p></div>
      {state === 'check' && <div className="panel" aria-live="polite"><h2>Ich prüfe deinen Zug …</h2></div>}
      {state === 'bad' && say(false, 'Noch nicht gut genug', 'Es gibt etwas Besseres. Versuch es noch mal.')}{state === 'error' && say(false, 'Stockfish antwortet nicht.', 'Versuch den Zug noch einmal.')}
      {over && say(state === 'good', state === 'good' ? 'Viel besser!' : 'Das war der Zug', `Stockfish empfiehlt ${x.m.betterSan}${x.m.betterLine.length > 1 ? `, danach zum Beispiel ${x.m.betterLine.slice(1).join(', ')}` : ''}.`)}
      {over && last && finish ? finish : <div className="btns">{over ? <button className="b p" autoFocus onClick={onNext}>{last ? 'Fertig' : 'Nächster Fehler'}</button> : <button className="b" disabled={!!tried} onClick={() => setState('shown')}>Zug zeigen</button>}</div>}
    </div></div>;
}

export function LearnStepScreen({ step, onPlay, ...rest }: { step: number; onDone(): void; finish: ReactNode; done: boolean; onPlay(): void }) {
  const s = LEARN_STEPS[step], base = { ...rest, title: s.title, kind: `Schritt ${step + 1}, ${s.kind}` };
  switch (s.type) {
    case 'lesson': return <Lesson {...base} pages={s.pages} />;
    case 'quiz': return <Quiz {...base} questions={s.questions} />;
    case 'fields': return <Fields {...base} />;
    case 'taps': return <Taps {...base} />;
    case 'playout': return <PlayOut {...base} fen={s.fen} bot={s.bot} goal={s.goal} task={s.task} seconds={s.seconds} />;
    case 'mistakes': return <Mistakes {...base} opening={s.opening} tactic={s.tactic} onPlay={onPlay} />;
    default: return null;
  }
}
