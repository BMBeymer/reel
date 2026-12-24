import type { Entry, Shelf } from './types.ts';

const pad = (n: number) => String(n).padStart(2, '0');

export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());

/** Builds an ISO date, or undefined if there is no such day. */
export function makeISO(year: number, month: number, day: number): string | undefined {
  const d = new Date(year, month - 1, day);
  return d.getMonth() === month - 1 && d.getDate() === day ? toISO(d) : undefined;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return toISO(new Date(y, m - 1, d + days));
}

/** 12.22, or 12.22.25 when the year is not `year`. */
export function shortDate(iso: string, year = new Date().getFullYear()): string {
  const [y, m, d] = iso.split('-').map(Number);
  return y === year ? `${m}.${d}` : `${m}.${d}.${pad(y % 100)}`;
}

/** Reads 12.22, 12/22 or 12.22.25. A date without a year gets `year`. */
export function parseShortDate(text: string, year = new Date().getFullYear()): string | undefined {
  const m = /^\s*(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2}|\d{4}))?\s*$/.exec(text);
  if (!m) return undefined;
  const y = m[3] === undefined ? year : m[3].length === 4 ? Number(m[3]) : 2000 + Number(m[3]);
  return makeISO(y, Number(m[1]), Number(m[2]));
}

export const RATINGS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

/** .5*, 3*, 4.5* */
export const formatRating = (r: number) => `${r === 0 ? '0' : String(r).replace(/^0/, '')}*`;

export const episodeCode = (e: Pick<Entry, 'season' | 'episode'>) =>
  e.season === undefined || e.episode === undefined ? '' : `${e.season}.${e.episode}`;

export const fullTitle = (e: Pick<Entry, 'title' | 'season' | 'episode'>) =>
  [e.title, episodeCode(e)].filter(Boolean).join(' ');

export const shortYear = (y: number) => `(${pad(y % 100)})`;

/** Two-digit years: up to five years ahead is this century, the rest is last century. */
export function expandYear(yy: number, now = new Date().getFullYear()): number {
  const century = now - (now % 100);
  return yy <= (now % 100) + 5 ? century + yy : century - 100 + yy;
}

export function shelfOf(e: Entry, today = todayISO()): Shelf {
  if (e.release && e.release > today) return 'soon';
  if (e.service) return 'available';
  if (e.release) return 'out';
  return e.shelf ?? 'out';
}

/** The release date until it is out, then where it streams, then its year. */
export function whereText(e: Entry, today = todayISO()): string {
  if (e.release && e.release > today) return shortDate(e.release, Number(today.slice(0, 4)));
  if (e.service) return e.service;
  return e.year ? shortYear(e.year) : '';
}
