import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../shared/types';

const api: Api = {
  botMove: (id, moves, ms, fen) => ipcRenderer.invoke('bot:move', id, moves, ms, fen),
  cancelBot: () => ipcRenderer.invoke('bot:cancel'),
  analyse: (moves, threat, deep) => ipcRenderer.invoke('analyse', moves, threat, deep),
  saveGame: g => ipcRenderer.invoke('games:save', g),
  listGames: () => ipcRenderer.invoke('games:list'),
  getEvals: id => ipcRenderer.invoke('evals:get', id),
  saveEval: (id, ply, a) => ipcRenderer.invoke('evals:save', id, ply, a),
  solvedPuzzles: () => ipcRenderer.invoke('puzzles:solved'),
  solvePuzzle: (id, clean) => ipcRenderer.invoke('puzzles:solve', id, clean),
  unminedGames: () => ipcRenderer.invoke('mistakes:games'),
  mistakes: () => ipcRenderer.invoke('mistakes:list'),
  saveMistakes: (id, list) => ipcRenderer.invoke('mistakes:save', id, list),
  reviews: () => ipcRenderer.invoke('reviews:list'),
  setReview: (id, card) => ipcRenderer.invoke('reviews:set', id, card),
  learnedSteps: () => ipcRenderer.invoke('learn:done'),
  learnStep: id => ipcRenderer.invoke('learn:finish', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSetting: (k, v) => ipcRenderer.invoke('settings:set', k, v),
};
contextBridge.exposeInMainWorld('api', api);
