import { expandYear, formatRating, fullTitle, makeISO, shelfOf, shortYear, todayISO } from './format.ts';
import { codeForService, serviceFromCode } from './services.ts';
import type { Entry, NewEntry, Shelf } from './types.ts';

export type ParseResult = { entries: NewEntry[]; skipped: string[] };

/**
 * Reads the Notes list format:
 *   Hells Kitchen 24.12 (26)(2.5*)(1.5)   watched: year, rating, date
 *   Minions & Monsters (26)(PC)*          to watch: year, service, particularly interested
 *   Harry Potter 1.1 (26)(M)(12.25)       to watch: year, service, release date
 */
export function parseNotes(text: string, now = new Date().getFullYear()): ParseResult {
  const entries: NewEntry[] = [];
  const skipped: string[] = [];
  let list: 'watched' | 'watch' = 'watched';
  let shelf: Shelf = 'available';
  let year = now;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*\d+\.(\s+|$)/, '').trim();
    if (!line || /^[=\s]+$/.test(line) || /^\d{4}$/.test(line)) continue;

    const media = /^media\s+(\d{4})$/i.exec(line);
    if (media) {
      year = Number(media[1]);
      continue;
    }
    if (/^watched:?$/i.test(line)) {
      list = 'watched';
      continue;
    }
    const header = /^(to watch|coming soon|out\s*\/)[^()]*(\(available\))?\s*:?$/i.exec(line);
    if (header) {
      list = 'watch';
      shelf = /^to/i.test(line) ? 'available' : /^coming/i.test(line) ? 'soon' : 'out';
      continue;
    }

    const entry = parseLine(line, list, shelf, year, now);
    if (entry) entries.push(entry);
    else skipped.push(line);
  }
  return { entries, skipped };
}

function parseLine(
  line: string,
  list: 'watched' | 'watch',
  shelf: Shelf,
  listYear: number,
  now: number,
): NewEntry | undefined {
  const entry: NewEntry = { list, kind: 'movie', title: '' };
  let rest = line;
  if (/\)\s*\*$/.test(rest)) {
    entry.priority = true;
    rest = rest.replace(/\s*\*$/, '');
  }

  let date: [number, number] | undefined;
  // Take the (..) groups off the end, one at a time, until one is not ours.
  for (;;) {
    const m = /^(.*?)\s*\(?([^()]+)\)$/.exec(rest);
    if (!m) break;
    const token = m[2].trim();
    const rating = /^(\d?(?:\.\d)?)\*$/.exec(token);
    const day = /^(\d{1,2})\.(\d{1,2})$/.exec(token);
    if (rating && rating[1] && entry.rating === undefined) {
      const value = Number(rating[1]);
      if (value > 5 || value * 2 !== Math.round(value * 2)) break;
      entry.rating = value;
    } else if (day && !date) {
      date = [Number(day[1]), Number(day[2])];
    } else if (/^\d{2}$/.test(token) && entry.year === undefined) {
      entry.year = expandYear(Number(token), now);
    } else if (serviceFromCode(token) && !entry.service) {
      entry.service = serviceFromCode(token);
    } else if (/^[A-Z]{2}$/.test(token) && !entry.region) {
      entry.region = token;
    } else break;
    rest = m[1];
  }
  if (entry.year === undefined && !(date && entry.rating !== undefined)) return undefined;

  if (date) {
    const iso = makeISO(list === 'watched' ? listYear : (entry.year ?? listYear), ...date);
    if (!iso) return undefined;
    if (list === 'watched') entry.watched = iso;
    else entry.release = iso;
  }
  if (list === 'watch') entry.shelf = shelf;

  const episode = /^(.+?)\s+(\d{1,2})\.(\d{1,2})$/.exec(rest);
  // "M3GAN 2.0" is a title: there is no episode 0.
  if (episode && Number(episode[3]) > 0) {
    entry.kind = 'tv';
    entry.title = episode[1];
    entry.season = Number(episode[2]);
    entry.episode = Number(episode[3]);
  } else {
    entry.title = rest.trim();
  }
  return entry.title ? entry : undefined;
}

const tag = (s: string | undefined) => (s ? `(${s})` : '');
const monthDay = (iso: string) => iso.split('-').slice(1).map(Number).join('.');

function noteLine(e: Entry): string {
  const year = e.year ? shortYear(e.year) : '';
  if (e.list === 'watched') {
    const rating = e.rating === undefined ? '' : tag(formatRating(e.rating));
    return `${fullTitle(e)} ${tag(e.region)}${year}${rating}${e.watched ? tag(monthDay(e.watched)) : ''}`;
  }
  // The format has no year on a release date, so one that differs from (yy) is left out.
  const release = e.release && Number(e.release.slice(0, 4)) === e.year ? tag(monthDay(e.release)) : '';
  const service = tag(e.service && codeForService(e.service));
  return `${fullTitle(e)} ${tag(e.region)}${year}${service}${release}${e.priority ? '*' : ''}`;
}

export const byWatched = (a: Entry, b: Entry) =>
  (a.watched ?? '').localeCompare(b.watched ?? '') || a.seq - b.seq;

/** Writes everything back out in the same format `parseNotes` reads. */
export function writeNotes(entries: Entry[], today = todayISO()): string {
  const out: string[] = [];
  const watched = entries.filter((e) => e.list === 'watched').sort(byWatched);
  const years = [...new Set(watched.map((e) => e.watched?.slice(0, 4) ?? ''))];
  for (const year of years) {
    out.push(`Media ${year || today.slice(0, 4)}`, '=====', 'Watched', '=====');
    watched
      .filter((e) => (e.watched?.slice(0, 4) ?? '') === year)
      .forEach((e, i) => out.push(`${i + 1}. ${noteLine(e)}`));
    out.push('');
  }
  const heads: [Shelf, string][] = [
    ['available', 'To watch (available):'],
    ['soon', 'Coming Soon:'],
    ['out', 'Out/ Unavailable:'],
  ];
  const watch = entries.filter((e) => e.list === 'watch').sort((a, b) => a.seq - b.seq);
  for (const [shelf, head] of heads) {
    const rows = watch.filter((e) => shelfOf(e, today) === shelf);
    if (rows.length) out.push(head, '=====', ...rows.map(noteLine), '');
  }
  return out.join('\n');
}

const identity = (e: NewEntry) =>
  [e.list, fullTitle(e).toLowerCase(), e.year ?? '', e.watched ?? ''].join('|');

/** Drops what is already saved, but keeps repeats that are in the notes themselves. */
export function onlyNew(existing: Entry[], incoming: NewEntry[]): NewEntry[] {
  const have = new Map<string, number>();
  for (const e of existing) have.set(identity(e), (have.get(identity(e)) ?? 0) + 1);
  return incoming.filter((e) => {
    const left = have.get(identity(e)) ?? 0;
    if (left > 0) have.set(identity(e), left - 1);
    return left === 0;
  });
}
