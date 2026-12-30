import { app, BrowserWindow, dialog, ipcMain, Menu, session } from 'electron';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Analysis, GameRecord } from '../shared/types';
import { Store } from './db';
import { Engine } from './engine';
import type { Mistake } from '../core/mistakes';
import type { ReviewCard } from '../core/reviews';
import { analyse, botMove, DEEP_MS } from './play';

// Für Tests: eigener Datenordner, damit echte Partien unberührt bleiben
if (process.env.OPENCHESS_DATA) app.setPath('userData', process.env.OPENCHESS_DATA);

let win: BrowserWindow | null = null;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  app.whenReady().then(start).catch(e => { dialog.showErrorBox('Openchess konnte nicht starten', String(e)); app.quit(); });
}

function start() {
  const dir = app.getPath('userData');
  mkdirSync(dir, { recursive: true });
  const store = new Store(join(dir, 'openchess.db'));
  const exe = join(app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources'), 'engine', 'stockfish.exe');
  const opponent = new Engine(exe, { Threads: 1, Hash: 64 });
  const analyst = new Engine(exe, { Threads: 2, Hash: 128 });

  ipcMain.handle('bot:move', (_e, id: string, moves: string[], ms: number | null, fen?: string) => botMove(opponent, id, moves, ms, fen));
  ipcMain.handle('bot:cancel', () => opponent.stop());
  ipcMain.handle('analyse', (_e, moves: string[], threat: boolean, deep?: boolean) => analyse(analyst, moves, threat, deep ? DEEP_MS : undefined));
  ipcMain.handle('games:save', (_e, g: GameRecord) => store.saveGame(g));
  ipcMain.handle('games:list', () => store.listGames());
  ipcMain.handle('evals:get', (_e, id: number) => store.evals(id));
  ipcMain.handle('evals:save', (_e, id: number, ply: number, a: Analysis) => store.saveEval(id, ply, a));
  ipcMain.handle('puzzles:solved', () => store.solvedPuzzles());
  ipcMain.handle('puzzles:solve', (_e, id: string, clean: boolean) => store.solvePuzzle(id, clean));
  ipcMain.handle('mistakes:games', () => store.unminedGames());
  ipcMain.handle('mistakes:list', () => store.mistakes());
  ipcMain.handle('mistakes:save', (_e, id: number, list: [Mistake, ReviewCard][]) => store.saveMistakes(id, list));
  ipcMain.handle('reviews:list', () => store.reviews());
  ipcMain.handle('reviews:set', (_e, id: string, c: ReviewCard | null) => store.setReview(id, c));
  ipcMain.handle('learn:done', () => store.learnedSteps());
  ipcMain.handle('learn:finish', (_e, id: string) => store.learnStep(id));
  ipcMain.handle('settings:get', () => store.settings());
  ipcMain.handle('settings:set', (_e, k: string, v: unknown) => store.setSetting(k, v));

  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 1024, minHeight: 700, backgroundColor: '#10131E', title: 'Openchess', show: false,
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.once('ready-to-show', () => win?.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(join(__dirname, 'renderer', 'index.html'));

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { opponent.kill(); analyst.kill(); store.close(); });
}
