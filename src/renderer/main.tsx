import '@lichess-org/chessground/assets/chessground.base.css';
import './design.css';
import './app.css';
import { createRoot } from 'react-dom/client';
import type { Api } from '../shared/types';
import { App } from './App';
import { installBoardPieces } from './pieces';

declare global { interface Window { api: Api } }

installBoardPieces();
createRoot(document.getElementById('root')!).render(<App />);
