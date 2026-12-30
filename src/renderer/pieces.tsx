import type { SVGProps } from 'react';
import type { PieceKey } from '../core/bots';

const base = (x: number, w: number) => `<rect x="${x}" y="34" width="${w}" height="7" rx="3"/>`;
const SHAPES: Record<PieceKey, (detail: string) => string> = {
  p: () => `<path d="M18 21h9c0 6 2 10 5 14H13c3-4 5-8 5-14Z"/><circle cx="22.5" cy="14" r="7"/>${base(10, 25)}`,
  r: () => `<path d="M11 8h6v4h3V8h5v4h3V8h6v9l-4 4v10l3 4H12l3-4V21l-4-4Z"/>${base(9, 27)}`,
  b: d => `<path d="M22.5 9c6 4 9 9 9 14 0 4-2 6-4.5 7.5L30 35H15l3-4.5C15.5 29 13.500 27 13.500 23c0-5 3-10 9-14Z"/><circle cx="22.5" cy="7" r="3"/><path d="m25 15-5 7" fill="none" style="stroke:${d}" stroke-width="2.4" stroke-linecap="round"/>${base(10, 25)}`,
  n: d => `<path d="M14 35c0-7 7-9 7-14-3 0-5 4-8 4s-6-3-4.500-6L15 10l1-6 5 4c8 0 14 7 14 16 0 5-1 8-1 11Z"/><circle cx="19" cy="14" r="1.7" style="fill:${d};stroke:none"/>${base(11, 26)}`,
  q: () => `<path d="m7 13 7 8 3-12 5.500 11L28 9l3 12 7-8-5 18 1 4H11l1-4Z"/><circle cx="7" cy="12" r="2.8"/><circle cx="17" cy="8" r="2.8"/><circle cx="28" cy="8" r="2.8"/><circle cx="38" cy="12" r="2.8"/>${base(9, 27)}`,
  k: () => `<path d="M20.500 3h4v4h4v4h-4v10h-4V11h-4V7h4Z"/><path d="M22.500 18c4-5 14-4 14 3 0 5-4 8-5 14h-18c-1-6-5-9-5-14 0-7 10-8 14-3Z"/>${base(9, 27)}`,
};

/** Figur in der Textfarbe, für Kacheln und Knöpfe. */
export function Piece({ kind, ...rest }: { kind: PieceKey } & SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 45 45" fill="currentColor" aria-hidden="true" {...rest} dangerouslySetInnerHTML={{ __html: SHAPES[kind]('var(--detail)') }} />;
}

/** Dieselben Formen als Hintergrundbilder für das Brett. */
export function installBoardPieces() {
  const roles: [string, PieceKey][] = [['pawn', 'p'], ['rook', 'r'], ['bishop', 'b'], ['knight', 'n'], ['queen', 'q'], ['king', 'k']];
  const css = roles.flatMap(([role, k]) => (['white', 'black'] as const).map(c => {
    const w = c === 'white', dark = '#171B2B';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" fill="${w ? '#fff' : dark}"${w ? ` stroke="${dark}" stroke-width="1.8" stroke-linejoin="round"` : ''}>${SHAPES[k](w ? dark : '#fff')}</svg>`;
    return `.cg-wrap piece.${role}.${c}{background-image:url("data:image/svg+xml,${encodeURIComponent(svg)}")}`;
  }));
  const el = document.createElement('style');
  el.textContent = css.join('\n');
  document.head.append(el);
}
