import type { SVGProps } from 'react';
import type { PieceKey } from '../core/bots';

const rect = (x: number, y: number, h: number, r = 1.5) => `<rect x="${x}" y="${y}" width="${45 - 2 * x}" height="${h}" rx="${r}"/>`;
/** Hals und Fuß haben alle Figuren gemeinsam, nur unterschiedlich breit. */
const foot = (x: number) => rect(x, 33.4, 6.6, 2);
const SHAPES: Record<PieceKey, (detail: string) => string> = {
  p: () => `<circle cx="22.5" cy="14.500" r="6"/><path d="M19.800 22.500h5.400c.3 5 2 8.500 5 11.500H14.800c3-3 4.700-6.500 5-11.500Z"/>${rect(15.5, 20, 3.2)}${foot(12)}`,
  r: () => `<path d="M12.500 8.500h4.700v3.200h3.100V8.500h4.400v3.200h3.100V8.500h4.700v8L29.700 19H15.300l-2.800-2.500Z"/><path d="M16.800 19h11.400c.2 6 1.200 11 3.300 15h-18c2.100-4 3.100-9 3.300-15Z"/>${foot(10.5)}`,
  b: d => `<circle cx="22.500" cy="7" r="2.500"/><path d="M22.500 9c4.900 3.600 7.500 7.200 7.500 10.800 0 2-.8 3.300-2.200 4.200H17.200c-1.400-.9-2.200-2.200-2.200-4.200 0-3.600 2.600-7.200 7.500-10.800Z"/><path d="m25.700 13.200-4.200 5.800" fill="none" style="stroke:${d}" stroke-width="2.200" stroke-linecap="round"/><path d="M19.300 26h6.400c.4 3.500 2.200 6 5 8H14.300c2.800-2 4.600-4.500 5-8Z"/>${rect(14.5, 23.5, 3.2)}${foot(11)}`,
  n: d => `<path d="M14.300 34c-.3-6.500 6.200-8.800 6.400-13.600-2.300.2-3.900 1.300-5.300 3-1.500 1.700-4.100 1.200-4.700-.9-.4-1.600.2-2.800 1.200-4.200l3.600-5.500.4-6.300 4.600 3.400C28.500 10 34 15.700 34 24c0 4-1.200 6.800-1.700 10Z"/><circle cx="19" cy="14.800" r="1.500" style="fill:${d};stroke:none"/>${foot(10.5)}`,
  q: () => `<circle cx="22.500" cy="6.800" r="2.300"/><path d="m11.500 11.500 5 3.600 2.600-5.300 3.400 4.700 3.400-4.700 2.600 5.300 5-3.600L30 23.500H15Z"/><path d="M18.300 26h8.400c.5 3.500 2.300 6 5.300 8H13c3-2 4.800-4.500 5.300-8Z"/>${rect(13.5, 23, 3.2)}${foot(10)}`,
  k: () => `<path d="M20.900 2.800h3.200v2.900H27v3.100h-2.900v3.700h-3.200V8.800H18V5.700h2.900Z"/><path d="M13.300 15.300c2.500-2.400 5.700-3.600 9.200-3.600s6.700 1.200 9.200 3.600L28.500 23.500h-12Z"/><path d="M18.300 26h8.400c.5 3.500 2.300 6 5.300 8H13c3-2 4.800-4.500 5.300-8Z"/>${rect(13.5, 23, 3.2)}${foot(10)}`,
};
/** Das Licht kommt von links: Die rechte Seite liegt im Schatten. */
const shaded = (kind: PieceKey, detail: string, shade: string) => `${SHAPES[kind](detail)}<clipPath id="s${kind}">${SHAPES[kind](detail)}</clipPath><path clip-path="url(#s${kind})" d="M25 0h20v45H23.500c3-9 3.500-13 2.500-22S24 9 25 0Z" style="fill:${shade};stroke:none"/>`;

/** Zwei Hölzer: Kante links, Licht, Schattenseite, Umriss, Einlage */
const WOODS = { light: ['#EBCB95', '#FFF4DC', '#BC8A4E', '#4A2810', '#5A3212'], dark: ['#4E2A15', '#7C4A2A', '#241108', '#170A04', '#EBCB95'] } as const;
export type Wood = keyof typeof WOODS;
const turned = (kind: PieceKey, wood: Wood, id: string, outline: number) => {
  const [edge, shine, shade, line, inlay] = WOODS[wood];
  return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="10" x2="35" y1="0" y2="0"><stop offset="0" stop-color="${edge}"/><stop offset=".32" stop-color="${shine}"/><stop offset="1" stop-color="${shade}"/></linearGradient></defs><g fill="url(#${id})" stroke="${line}" stroke-width="${outline}" stroke-linejoin="round">${SHAPES[kind](inlay)}</g>`;
};

/** Figur in der Textfarbe, für Knöpfe und Wege. Mit `wood` als gedrechselte Holzfigur. */
export function Piece({ kind, wood, ...rest }: { kind: PieceKey; wood?: Wood } & SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 45 45" fill="currentColor" aria-hidden="true" {...rest} dangerouslySetInnerHTML={{ __html: wood ? turned(kind, wood, `t${wood}`, 0.6) : shaded(kind, 'var(--detail)', 'rgb(20 9 3/.17)') }} />;
}

/** Dieselben Formen als Hintergrundbilder für das Brett. */
export function installBoardPieces() {
  const roles: [string, PieceKey][] = [['pawn', 'p'], ['rook', 'r'], ['bishop', 'b'], ['knight', 'n'], ['queen', 'q'], ['king', 'k']];
  const css = roles.flatMap(([role, k]) => (['white', 'black'] as const).map(c =>
    `.cg-wrap piece.${role}.${c}{background-image:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">${turned(k, c === 'white' ? 'light' : 'dark', 'g', 1.3)}</svg>`)}")}`));
  const el = document.createElement('style');
  el.textContent = css.join('\n');
  document.head.append(el);
}
