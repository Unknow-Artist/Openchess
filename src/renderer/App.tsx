import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { currentLearn, gameGoal, LEARN_STEPS } from '../core/learn';
import { Finish } from './Finish';
import { LearnStepScreen } from './LearnStep';
import { LearnTrail } from './LearnTrail';
import type { GameRecord, HelpKey } from '../shared/types';
import { GameScreen } from './GameScreen';
import { useGame, type GameOptions } from './game';
import { currentStep, PER_LEVEL, PER_STEP, puzzleById, stepCount, tacticCount, STEPS, tacticTotal } from '../core/puzzles';
import { answer, dayKey, dueIds, ROUND, type ReviewCard } from '../core/reviews';
import { isOwn, type Mistake } from '../core/mistakes';
import { mineGames } from './mine';
import { PuzzleScreen, type PuzzleRun } from './PuzzleScreen';
import { PuzzleTrail } from './PuzzleTrail';
import { Tactics } from './Tactics';
import { History } from './History';
import { Review } from './Review';
import type { Practice } from '../core/progress';
import { ProgressScreen } from './Progress';
import { Menu } from './Menu';
import { play, prepare, setMusicVolume, setSound, setVolume } from './sound';
import { Gear, Settings, type Prefs } from './Settings';
import { Opponents } from './Opponents';

export type Screen = { name: 'tactics' | 'menu' | 'opponents' | 'game' | 'history' | 'progress' } | { name: 'trail' | 'learn'; step?: number } | { name: 'learnstep'; step: number } | { name: 'puzzle'; run: PuzzleRun } | { name: 'replay'; game: GameRecord };
const PARENT: Record<Screen['name'], [Screen['name'], string] | null> = {
  menu: null, opponents: ['menu', 'Hauptmenü'], history: ['menu', 'Hauptmenü'], progress: ['menu', 'Hauptmenü'], game: ['opponents', 'Spielen'], trail: ['menu', 'Hauptmenü'], tactics: ['menu', 'Hauptmenü'], learn: ['menu', 'Hauptmenü'], learnstep: ['learn', 'Lernweg'], puzzle: ['trail', 'Rätselweg'], replay: ['history', 'Zuletzt gespielt'],
};
const DEFAULTS: GameOptions = { opponentId: 'nora', coach: false, strength: 'passend', color: 'white', time: '0', helps: ['chat', 'hints', 'undo'] as HelpKey[] };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'menu' });
  const [prefs, setPrefs] = useState<Prefs>({ sound: true, effects: true, music: true, volume: 100, musicVolume: 100, theme: 'dark' }), [settings, setSettings] = useState(false), { theme } = prefs;
  const [options, setOptions] = useState(DEFAULTS);
  const [ready, setReady] = useState(false);
  const [learned, setLearned] = useState<ReadonlySet<string>>(new Set());
  // Welche Partie gehört zu welchem Schritt des Lernwegs? Bleibt gespeichert, damit das Ziel auch nach dem Fortsetzen gilt.
  const [quest, setQuest] = useState<{ step: number; startedAt: string } | null>(null);
  const game = useGame(s => s.game);
  // Schritt, der in diesem Durchgang zum ersten Mal geschafft wurde
  const fresh = useRef<number | null>(null);
  const [reviews, setReviews] = useState<ReadonlyMap<string, ReviewCard>>(new Map());
  // Aussortiertes behält seinen Termin, wird aber nirgends mehr gezeigt. So lässt es sich zurückholen.
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const cards = useMemo(() => new Map([...reviews].filter(([id]) => !dropped.has(id))), [reviews, dropped]);
  const drop = (ids: ReadonlySet<string>) => { setDropped(ids); void window.api.setSetting('dropped', [...ids]); };
  const [mistakes, setMistakes] = useState<ReadonlyMap<string, Mistake>>(new Map()), [loaded, setLoaded] = useState(false);
  const [solved, setSolved] = useState<ReadonlySet<string>>(new Set());
  const review = (id: string, clean: boolean) => {
    const old = reviews.get(id) ?? null, card = answer(old, clean, dayKey());
    if (card === old) return;
    setReviews(m => { const n = new Map(m); if (card) n.set(id, card); else n.delete(id); return n; });
    void window.api.setReview(id, card);
  };
  const due = dueIds(cards, dayKey());
  const runReview = () => go({ name: 'puzzle', run: { kind: 'review', ids: due.slice(0, ROUND) } });
  // Fehlversuche sind schon beim ersten Fehler vermerkt
  const solve = (id: string, clean: boolean) => { if (clean) review(id, true); if (isOwn(id)) return; setSolved(old => new Set(old).add(id)); void window.api.solvePuzzle(id, clean); };

  const learn = (i: number) => {
    const id = LEARN_STEPS[i].id;
    if (learned.has(id)) return;
    fresh.current = i;
    setLearned(old => new Set(old).add(id)); void window.api.learnStep(id);
  };

  useEffect(() => {
    window.api.learnedSteps().then(ids => setLearned(new Set(ids))).catch(() => {});
    // Kennungen ohne Rätsel überspringen, falls eine spätere Auswahl anders aussieht
    Promise.all([window.api.reviews(), window.api.mistakes()]).then(([r, m]) => {
      const own = new Map(m.map(x => [x.id, x]));
      setMistakes(own); setReviews(new Map(r.filter(([id]) => own.has(id) || puzzleById(id)))); setLoaded(true);
    }).catch(() => {});
    window.api.solvedPuzzles().then(ids => setSolved(new Set(ids))).catch(() => {});
    window.api.getSettings().then(s => {
      // Wer die Töne vor 0.16.0 ausgeschaltet hat, bekommt auch keine Effekte
      const p: Prefs = { sound: s.sound !== false, effects: (s.effects ?? s.sound) !== false, music: (s.music ?? s.sound) !== false, volume: typeof s.volume === 'number' ? s.volume : 100, musicVolume: typeof s.musicVolume === 'number' ? s.musicVolume : 100, theme: s.theme === 'light' ? 'light' : 'dark' };
      setPrefs(p); setSound('sound', p.sound); setSound('effects', p.effects); setVolume(p.volume); setMusicVolume(p.musicVolume); setSound('music', p.music); prepare();
      if (Array.isArray(s.dropped)) setDropped(new Set(s.dropped as string[]));
      if (s.quest) setQuest(s.quest as { step: number; startedAt: string });
      if (s.options) setOptions({ ...DEFAULTS, ...(s.options as GameOptions) });
    }).finally(() => setReady(true));
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const go = useCallback((s: Screen) => {
    setScreen(old => { if (old.name === 'game' && s.name !== 'game') useGame.getState().leave(); return s; });
    scrollTo(0, 0);
  }, []);
  const change = (o: Partial<GameOptions>) => setOptions(old => { const n = { ...old, ...o }; void window.api.setSetting('options', n); return n; });
  const setPref = (c: Partial<Prefs>) => {
    // Wer bei Lautstärke 0 einschaltet, soll auch etwas hören
    if ((c.sound || c.effects || c.music) && !prefs.volume) c = { ...c, volume: 50 };
    if (c.music && !prefs.musicVolume) c = { ...c, musicVolume: 50 };
    setPrefs({ ...prefs, ...c });
    // Alle Schalter speichern, damit sie nach dem Neustart unabhängig bleiben
    for (const [k, v] of Object.entries({ sound: prefs.sound, effects: prefs.effects, music: prefs.music, ...c })) void window.api.setSetting(k, v);
    if (c.volume !== undefined) setVolume(c.volume);
    if (c.musicVolume !== undefined) setMusicVolume(c.musicVolume);
    if (c.sound !== undefined) setSound('sound', c.sound);
    if (c.effects !== undefined) setSound('effects', c.effects);
    if (c.music !== undefined) setSound('music', c.music);
    // Beim Einschalten gleich eine Probe
    if (c.sound) play('move');
    if (c.effects) play('right');
  };

  // Neue Partien im Hintergrund nach großen Fehlern durchsuchen, aber nie, während du spielst oder Stockfish für dich rechnet
  const latest = useRef(reviews); latest.current = reviews;
  const [analysed, setAnalysed] = useState<GameRecord | null>(null);
  const rest = loaded && screen.name !== 'progress' && screen.name !== 'game' && screen.name !== 'learnstep' && screen.name !== 'puzzle' && (screen.name !== 'replay' || analysed === screen.game || !screen.game.result);
  useEffect(() => {
    if (!rest) return;
    let live = true;
    const t = setTimeout(() => void mineGames(() => live, async (g, list) => {
      const cards = list.map(m => [m, answer(latest.current.get(m.id) ?? null, false, dayKey())!] as [Mistake, ReviewCard]);
      await window.api.saveMistakes(g.id!, cards);
      setMistakes(old => new Map([...old, ...cards.map(([m]) => [m.id, m] as const)]));
      setReviews(old => new Map([...old, ...cards.map(([m, c]) => [m.id, c] as const)]));
    }).catch(() => {}), 1000);
    return () => { live = false; clearTimeout(t); };
  }, [rest]);

  const runLearn = (i: number) => {
    const s = LEARN_STEPS[i];
    fresh.current = null;
    if (s.type === 'puzzles') return go({ name: 'puzzle', run: { kind: 'learn', step: i, set: s.set } });
    if (s.type !== 'game') return go({ name: 'learnstep', step: i });
    useGame.getState().start({ opponentId: s.bot, coach: false, strength: 'passend', color: 'white', time: '0', helps: ['chat', 'hints', 'undo'] });
    const q = { step: i, startedAt: useGame.getState().game!.startedAt };
    setQuest(q); void window.api.setSetting('quest', q);
    go({ name: 'game' });
  };
  // Direkt zur ersten Reihe, die noch nicht geschafft ist
  const practise = (p: Practice) => {
    if (p.type === 'learn') return runLearn(LEARN_STEPS.findIndex(s => s.id === p.id));
    const open = (n: number, ok: (i: number) => boolean) => Math.max(0, [...Array(n).keys()].findIndex(i => !ok(i)));
    go({ name: 'puzzle', run: p.type === 'mate' ? { kind: 'step', step: open(8, i => stepCount(i, solved) === PER_STEP) } : { kind: 'tactic', motif: p.motif, level: open(3, i => tacticCount(p.motif, i, solved) === PER_LEVEL) } });
  };
  const active = screen.name === 'game' && quest && game?.startedAt === quest.startedAt ? quest : null, task = active && LEARN_STEPS[active.step];
  const reached = useMemo(() => (task?.type === 'game' && game ? gameGoal(task.goal, game) : 'open'), [task, game]);
  useEffect(() => { if (active && reached === 'done') learn(active.step); }, [reached]);
  const finish = (i: number) => <Finish step={i} learned={learned} promote={fresh.current === i} onBack={() => go({ name: 'learn' })} />;

  const parent: [Screen['name'], string] | null = screen.name === 'puzzle' && screen.run.kind === 'tactic' ? ['tactics', 'Taktik'] : active || (screen.name === 'puzzle' && screen.run.kind === 'learn') ? ['learn', 'Lernweg'] : PARENT[screen.name];
  useEffect(() => {
    // Esc öffnet die Einstellungen. Ist schon etwas offen, schließt es zuerst das.
    // Zuerst dran sein (capture), sonst ist das andere Fenster schon weg. Ohne preventDefault ginge der Dialog sofort wieder zu.
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.repeat && !document.querySelector('.modal,.promo,dialog')) { e.preventDefault(); setSettings(true); } };
    addEventListener('keydown', f, true);
    return () => removeEventListener('keydown', f, true);
  }, []);

  if (!ready) return null;
  return <main>
    {parent && <nav className="top" aria-label="Zurück">
      <button className="b" onClick={() => go({ name: parent[0] } as Screen)}>← {parent[1]}</button>
      {parent[0] !== 'menu' && <button className="b" onClick={() => go({ name: 'menu' })}>Hauptmenü</button>}
    </nav>}
    <Gear onClick={() => setSettings(true)} />
    {settings && <Settings prefs={prefs} clock={screen.name === 'game' && !!game && !game.result && game.whiteMs !== null} onChange={setPref} onTry={() => play(prefs.sound ? 'move' : 'right')} onClose={() => setSettings(false)} />}
    <div className="screen" key={screen.name}>
      {screen.name === 'menu' && <Menu due={due.length} onReview={runReview} theme={theme} learnText={currentLearn(learned) < LEARN_STEPS.length ? `Schritt ${currentLearn(learned) + 1} von ${LEARN_STEPS.length}` : 'Ganzer Weg geschafft'} onLearn={() => go({ name: 'learn' })} puzzleText={currentStep(solved) < STEPS ? `Stufe ${currentStep(solved) + 1} von ${STEPS}` : 'Ganzer Weg geschafft'} tacticText={tacticTotal(solved)[0] ? `${tacticTotal(solved)[0]} von ${tacticTotal(solved)[1]} gelöst` : 'Gabel, Spieß und mehr'} onTactics={() => go({ name: 'tactics' })} onPuzzles={() => go({ name: 'trail' })} onCoach={() => { change({ coach: true }); go({ name: 'opponents' }); }} onPlay={time => { change(time ? { coach: false, time } : { coach: false }); go({ name: 'opponents' }); }} onHistory={() => go({ name: 'history' })} onProgress={() => go({ name: 'progress' })} />}
      {screen.name === 'progress' && <ProgressScreen onPlay={() => go({ name: 'opponents' })} onPractice={practise} />}
      {screen.name === 'opponents' && <Opponents options={options} onChange={change} onStart={id => { useGame.getState().start({ ...options, opponentId: id }); go({ name: 'game' }); }} />}
      {screen.name === 'game' && <GameScreen key={game?.startedAt} quest={active && task ? { title: task.title, about: task.about, state: reached, finish: finish(active.step) } : undefined} onAgain={() => (active ? runLearn(active.step) : go({ name: 'opponents' }))} onReplay={game => go({ name: 'replay', game })} />}
      {screen.name === 'trail' && <PuzzleTrail dropped={reviews.size - cards.size} onRestore={() => drop(new Set())} own={[...cards.keys()].filter(isOwn).length} reviews={cards} due={due.length} onReview={runReview} solved={solved} start={screen.step} onRun={run => go({ name: 'puzzle', run })} />}
      {screen.name === 'puzzle' && <PuzzleScreen onDrop={(id, out) => drop(new Set(out ? [...dropped, id] : [...dropped].filter(x => x !== id)))} reviews={cards} mistakes={mistakes} onMiss={id => review(id, false)} finish={screen.run.kind === 'learn' ? finish(screen.run.step) : undefined} onAll={() => screen.run.kind === 'learn' && learn(screen.run.step)} run={screen.run} solved={solved} onSolve={solve} onBack={step => go(screen.run.kind === 'tactic' ? { name: 'tactics' } : screen.run.kind === 'learn' ? { name: 'learn' } : { name: 'trail', step })} />}
      {screen.name === 'learn' && <LearnTrail learned={learned} start={screen.step} onRun={runLearn} />}
      {screen.name === 'learnstep' && <LearnStepScreen key={screen.step} step={screen.step} done={learned.has(LEARN_STEPS[screen.step].id)} onDone={() => learn(screen.step)} finish={finish(screen.step)} onPlay={() => go({ name: 'opponents' })} />}
      {screen.name === 'tactics' && <Tactics solved={solved} onRun={run => go({ name: 'puzzle', run })} />}
      {screen.name === 'history' && <History onPlay={() => go({ name: 'opponents' })} onOpen={game => go({ name: 'replay', game })} onResume={g => { useGame.getState().resume(g); go({ name: 'game' }); }} />}
      {screen.name === 'replay' && <Review game={screen.game} kept={[...mistakes.values()].filter(m => m.startedAt === screen.game.startedAt && cards.has(m.id)).length} onDone={() => setAnalysed(screen.game)} />}
    </div>
  </main>;
}
