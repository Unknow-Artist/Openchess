/** Eine Kandidatenzeile von Stockfish. Werte gelten aus Sicht der Seite am Zug. */
export interface Line { rank: number; depth: number; cp: number; mate: number | null; pv: string[] }

export const MATE_CP = 10000;

export function parseInfo(text: string): Line | null {
  const w = text.trim().split(/\s+/);
  if (w[0] !== 'info' || !w.includes('score')) return null;
  // Schranken sind keine fertigen Bewertungen
  if (w.includes('lowerbound') || w.includes('upperbound')) return null;
  const after = (k: string) => { const i = w.indexOf(k); return i < 0 ? undefined : w[i + 1]; };
  const s = w.indexOf('score'), kind = w[s + 1], value = Number(w[s + 2]);
  if (!Number.isFinite(value)) return null;
  const pvAt = w.indexOf('pv');
  const mate = kind === 'mate' ? value : null;
  return {
    rank: Number(after('multipv') ?? 1),
    depth: Number(after('depth') ?? 0),
    mate,
    // "mate 0" heißt: Die Seite am Zug ist matt
    cp: mate === null ? value : mate > 0 ? MATE_CP - mate : -MATE_CP - mate,
    pv: pvAt < 0 ? [] : w.slice(pvAt + 1),
  };
}

export function winChance(cp: number): number {
  if (Math.abs(cp) > MATE_CP - 1000) return cp > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export type Verdict = 'gut' | 'ungenau' | 'fehler' | 'patzer';
export const VERDICTS: Record<Verdict, { label: string; mark: string }> = {
  gut: { label: 'Guter Zug', mark: '' },
  ungenau: { label: 'Ungenau', mark: '?!' },
  fehler: { label: 'Fehler', mark: '?' },
  patzer: { label: 'Patzer', mark: '??' },
};

/** cp-Werte aus Sicht von Weiß, vor und nach dem Zug. */
export function judge(before: number, after: number, whiteMoved: boolean): Verdict {
  const sign = whiteMoved ? 1 : -1;
  const loss = winChance(before * sign) - winChance(after * sign);
  return loss < 5 ? 'gut' : loss < 10 ? 'ungenau' : loss < 15 ? 'fehler' : 'patzer';
}
