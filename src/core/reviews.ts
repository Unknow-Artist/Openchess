/** Wiederholung: Ein Rätsel, das nicht auf Anhieb klappt, kommt nach festen Abständen wieder. */
export interface ReviewCard { stage: number; /** Kalendertag, ab dem es fällig ist, als JJJJ-MM-TT */ due: string }

/** Tage bis zur nächsten Wiederholung. Danach sitzt das Rätsel und fällt heraus. */
export const GAPS = [2, 5, 12, 30];
/** So viele Rätsel hat eine Runde höchstens. */
export const ROUND = 10;

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayKey = (d = new Date()) => key(d);
const date = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (day: string, n: number) => { const d = date(day); d.setDate(d.getDate() + n); return key(d); };
export const daysUntil = (from: string, to: string) => Math.round((date(to).getTime() - date(from).getTime()) / 864e5);

/** Neuer Stand nach einem Versuch. `clean` heißt ohne Fehlversuch und ohne Hilfe. Gleicher Stand heißt: nichts zu tun. */
export function answer(card: ReviewCard | null, clean: boolean, today: string): ReviewCard | null {
  if (!clean) return { stage: 0, due: addDays(today, GAPS[0]) };
  // Zu früh gelöst zählt nicht, sonst fehlt der Abstand zum Vergessen
  if (!card || card.due > today) return card;
  const stage = card.stage + 1;
  return stage < GAPS.length ? { stage, due: addDays(today, GAPS[stage]) } : null;
}

/** Fällige Rätsel, die ältesten zuerst. */
export const dueIds = (cards: ReadonlyMap<string, ReviewCard>, today: string): string[] =>
  [...cards].filter(([, c]) => c.due <= today).sort((a, b) => (a[1].due < b[1].due ? -1 : a[1].due > b[1].due ? 1 : a[0] < b[0] ? -1 : 1)).map(([id]) => id);

export const inDays = (n: number) => (n <= 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`);
