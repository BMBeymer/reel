import { fullTitle, makeISO, servicesOf, starText } from './format.ts';
import type { Entry } from './types.ts';

export type Filter = {
  /** Any of these, written like 3.5★. "None" is not rated. */
  ratings: string[];
  releaseFrom: string;
  releaseTo: string;
  watchedFrom: string;
  watchedTo: string;
  services: string[];
  interested: boolean;
  rewatch: boolean;
};
export const NO_FILTER: Filter = {
  ratings: [], releaseFrom: '', releaseTo: '', watchedFrom: '', watchedTo: '', services: [], interested: false, rewatch: false,
};
export const NOT_RATED = 'None';

export type Column = 'title' | 'year' | 'rating' | 'watched' | 'mine';
export type Sort = { by: Column; desc: boolean };

const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();
const century = (s: string) => (s.length === 4 ? Number(s) : 2000 + Number(s));

/**
 * One end of a range: 2026, 12/2026, 12.22 (this year) or 12.22.25. A year or month
 * means its first day at the start of a range and its last day at the end.
 */
export function parseBound(text: string, end: boolean, now = new Date().getFullYear()): string | undefined {
  const t = text.trim();
  if (/^\d{4}$/.test(t)) return end ? `${t}-12-31` : `${t}-01-01`;
  const month = /^(\d{1,2})[./-](\d{4})$/.exec(t);
  if (month) {
    const [m, y] = [Number(month[1]), Number(month[2])];
    return m >= 1 && m <= 12 ? makeISO(y, m, end ? lastDay(y, m) : 1) : undefined;
  }
  const day = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}|\d{2}))?$/.exec(t);
  return day ? makeISO(day[3] ? century(day[3]) : now, Number(day[1]), Number(day[2])) : undefined;
}

/** True when something is typed that cannot be read as a date. */
export const badBound = (text: string) => !!text.trim() && !parseBound(text, false);

function inRange(first: string | undefined, last: string | undefined, from: string, to: string): boolean {
  const lo = parseBound(from, false);
  const hi = parseBound(to, true);
  if (!lo && !hi) return true;
  if (!first || !last) return false;
  return (!lo || last >= lo) && (!hi || first <= hi);
}

export function countFilters(f: Filter): number {
  return [
    f.ratings.length, parseBound(f.releaseFrom, false) || parseBound(f.releaseTo, true),
    parseBound(f.watchedFrom, false) || parseBound(f.watchedTo, true), f.services.length, f.interested, f.rewatch,
  ].filter(Boolean).length;
}

export function passes(e: Entry, f: Filter): boolean {
  if (f.ratings.length && !f.ratings.includes(e.rating === undefined ? NOT_RATED : starText(e.rating))) return false;
  if (f.services.length && !servicesOf(e).some((s) => f.services.includes(s))) return false;
  if (f.interested && !e.priority) return false;
  if (f.rewatch && !e.rewatch) return false;
  // With only a year to go on, anything that touches that year counts.
  const first = e.release ?? (e.year ? `${e.year}-01-01` : undefined);
  const last = e.release ?? (e.year ? `${e.year}-12-31` : undefined);
  return inRange(first, last, f.releaseFrom, f.releaseTo) && inRange(e.watched, e.watched, f.watchedFrom, f.watchedTo);
}

type Sortable = Pick<Entry, 'title' | 'year' | 'release' | 'rating' | 'watched' | 'season' | 'episode'>;

const plain = (s: string) => s.toLowerCase().replace(/^(the|a|an) /, '');
const byTitle = (a: Sortable, b: Sortable) =>
  plain(a.title).localeCompare(plain(b.title)) || (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0);
const VALUE: Record<'year' | 'rating' | 'watched', (e: Sortable) => string | undefined> = {
  year: (e) => e.release ?? (e.year ? String(e.year) : undefined),
  rating: (e) => (e.rating === undefined ? undefined : e.rating.toFixed(1)),
  watched: (e) => e.watched,
};

/** Sorts a copy. Rows without a value always go last, and ties keep the order they came in. */
export function sortRows<T extends Sortable>(rows: T[], sort: Sort): T[] {
  if (sort.by === 'mine') return rows;
  const sign = sort.desc ? -1 : 1;
  if (sort.by === 'title') return [...rows].sort((a, b) => sign * byTitle(a, b));
  const value = VALUE[sort.by];
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === undefined || y === undefined) return x === y ? 0 : x === undefined ? 1 : -1;
    return sign * x.localeCompare(y);
  });
}

/** Hand-made order. New rows have no place yet: they go on top of watched and at the end of to watch. */
export function inMyOrder(rows: Entry[], newFirst: boolean): Entry[] {
  const placed = rows.filter((e) => e.pos !== undefined).sort((a, b) => a.pos! - b.pos!);
  const fresh = rows.filter((e) => e.pos === undefined);
  return newFirst ? [...fresh, ...placed] : [...placed, ...fresh];
}

export function move<T>(rows: T[], from: number, to: number): T[] {
  const next = [...rows];
  next.splice(Math.max(0, Math.min(rows.length - 1, to)), 0, ...next.splice(from, 1));
  return next;
}

export const matchesText = (e: Pick<Entry, 'title' | 'season' | 'episode' | 'note' | 'was'>, find: string) =>
  [fullTitle(e), e.was ? fullTitle({ ...e, title: e.was }) : '', e.note ?? ''].join('\n').toLowerCase().includes(find.trim().toLowerCase());

/**
 * Draws at random from what has not come up yet: first the titles marked as particularly
 * interested, then the rest. After everything has come up it starts over.
 */
export function drawNext<T extends Pick<Entry, 'id' | 'priority'>>(
  pool: T[], shown: string[], last: string | undefined, random: () => number,
): { pick: T; shown: string[] } | undefined {
  if (!pool.length) return undefined;
  let seen = shown;
  let left = pool.filter((e) => !seen.includes(e.id));
  if (!left.length) {
    seen = [];
    left = pool.length > 1 ? pool.filter((e) => e.id !== last) : pool;
  }
  const first = left.filter((e) => e.priority);
  const from = first.length ? first : left;
  const pick = from[Math.floor(random() * from.length)];
  return { pick, shown: [...seen, pick.id] };
}
