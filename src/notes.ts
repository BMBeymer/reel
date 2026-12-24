import { expandYear, formatRating, formerGroup, fullTitle, groupOf, makeISO, REWATCH, sameTitle, servicesOf, shelfOf, shortYear, todayISO } from './format.ts';
import { codeForService, serviceFromCode } from './services.ts';
import type { CustomList, Entry, ImportedList, NewEntry, NewItem, Shelf } from './types.ts';

/** The arrow in exports from before it was turned around. */
const OLD_REWATCH = '↻';

export type ParseResult = { entries: NewEntry[]; lists: ImportedList[]; skipped: string[] };

/**
 * Reads the Notes list format:
 *   Hells Kitchen 24.12 (26)(2.5*)(1.5)   watched: year, rating, date
 *   Minions & Monsters (26)(PC)*          to watch: year, service, particularly interested
 *   Harry Potter 1.1 (26)(M)(12.25)       to watch: year, service, release date
 * The app adds (↻) for a rewatch, (TV) for a show with no episode, and custom lists
 * under "List: name" or "Ranked list: name". A line "Note: ..." belongs to the title above it.
 */
export function parseNotes(text: string, now = new Date().getFullYear()): ParseResult {
  const entries: NewEntry[] = [];
  const skipped: string[] = [];
  let list: 'watched' | 'watch' = 'watched';
  let shelf: Shelf = 'available';
  let year = now;
  const lists: ImportedList[] = [];
  let custom: ImportedList | undefined;
  let above: NewEntry | undefined;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*\d+\.(\s+|$)/, '').trim();
    if (!line || /^[=\s]+$/.test(line) || /^\d{4}$/.test(line)) continue;

    const note = /^note:\s*(.+)$/i.exec(line);
    if (note && above) {
      above.note = note[1];
      continue;
    }
    above = undefined;

    const named = /^(ranked )?list:\s*(.+)$/i.exec(line);
    if (named) {
      custom = { name: named[2], ranked: !!named[1], items: [] };
      lists.push(custom);
      continue;
    }
    const media = /^media\s+(\d{4})$/i.exec(line);
    if (media) {
      year = Number(media[1]);
      custom = undefined;
      continue;
    }
    if (/^watched:?$/i.test(line)) {
      list = 'watched';
      custom = undefined;
      continue;
    }
    const header = /^(to watch|coming soon|out\s*\/)[^()]*(\(available\))?\s*:?$/i.exec(line);
    if (header) {
      list = 'watch';
      custom = undefined;
      shelf = /^to/i.test(line) ? 'available' : /^coming/i.test(line) ? 'soon' : 'out';
      continue;
    }

    if (custom) {
      const found = parseLine(line, 'watch', 'out', year, now, false);
      if (found) custom.items.push(toItem(found));
      else skipped.push(line);
      continue;
    }
    const entry = parseLine(line, list, shelf, year, now);
    if (entry) entries.push((above = entry));
    else skipped.push(line);
  }
  return { entries, lists, skipped };
}

export const toItem = ({ kind, title, year, tmdb, rewatch }: NewEntry): NewItem => ({
  kind,
  title,
  year,
  ...(tmdb ? { tmdb } : {}),
  ...(rewatch ? { rewatch } : {}),
});

function parseLine(
  line: string,
  list: 'watched' | 'watch',
  shelf: Shelf,
  listYear: number,
  now: number,
  episodes = true,
): NewEntry | undefined {
  const entry: NewEntry = { list, kind: 'movie', title: '' };
  let rest = line;
  if (/\)\s*\*$/.test(rest)) {
    entry.priority = true;
    rest = rest.replace(/\s*\*$/, '');
  }

  let date: [number, number] | undefined;
  const services: string[] = [];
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
    } else if ((token === REWATCH || token === OLD_REWATCH) && !entry.rewatch) {
      entry.rewatch = true;
    } else if (token === 'TV' && entry.kind === 'movie') {
      entry.kind = 'tv';
    } else if (serviceFromCode(token)) {
      services.unshift(serviceFromCode(token)!);
    } else if (/^[A-Z]{2}$/.test(token) && !entry.region) {
      entry.region = token;
    } else break;
    rest = m[1];
  }
  if (entry.year === undefined && entry.kind !== 'tv' && !(date && entry.rating !== undefined)) return undefined;

  if (date) {
    const iso = makeISO(list === 'watched' ? listYear : (entry.year ?? listYear), ...date);
    if (!iso) return undefined;
    if (list === 'watched') entry.watched = iso;
    else entry.release = iso;
  }
  if (list === 'watch') entry.shelf = shelf;
  if (services.length) entry.service = services[0];
  if (services.length > 1) entry.services = services;

  const episode = episodes && /^(.+?)\s+(\d{1,2})\.(\d{1,2})$/.exec(rest);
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

const noteLine = (e: Entry) =>
  titleLine(e) + (e.note ? `\n   Note: ${e.note.replace(/\s*\n\s*/g, ' ')}` : '');

function titleLine(e: Entry): string {
  const year = (e.kind === 'tv' && e.episode === undefined ? '(TV)' : '') + (e.year ? shortYear(e.year) : '');
  const again = e.rewatch ? tag(REWATCH) : '';
  if (e.list === 'watched') {
    const rating = e.rating === undefined ? '' : tag(formatRating(e.rating));
    return `${fullTitle(e)} ${tag(e.region)}${year}${again}${rating}${e.watched ? tag(monthDay(e.watched)) : ''}`;
  }
  // The format has no year on a release date, so one that differs from (yy) is left out.
  const release = e.release && Number(e.release.slice(0, 4)) === e.year ? tag(monthDay(e.release)) : '';
  const service = servicesOf(e).map((s) => tag(codeForService(s))).join('');
  return `${fullTitle(e)} ${tag(e.region)}${year}${again}${service}${release}${e.priority ? '*' : ''}`;
}

export const byWatched = (a: Entry, b: Entry) =>
  (a.watched ?? '').localeCompare(b.watched ?? '') || a.seq - b.seq;

/** Writes everything back out in the same format `parseNotes` reads. */
export function writeNotes(entries: Entry[], lists: CustomList[] = [], today = todayISO()): string {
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
  for (const l of lists) {
    out.push(`${l.ranked ? 'Ranked list' : 'List'}: ${l.name}`, '=====');
    l.items.forEach((x, i) =>
      out.push(`${i + 1}. ${x.title} ${x.kind === 'tv' ? '(TV)' : ''}${x.year ? shortYear(x.year) : ''}${x.rewatch ? tag(REWATCH) : ''}`),
    );
    out.push('');
  }
  return out.join('\n');
}

const identity = (e: NewEntry, title = e.title) =>
  [e.list, fullTitle({ ...e, title }).toLowerCase(), e.year ?? '', e.watched ?? ''].join('|');

/**
 * Drops what is already saved, but keeps repeats that are in the notes themselves. Something
 * renamed from TMDB still counts as saved when the notes have its old name.
 */
export function onlyNew(existing: Entry[], incoming: NewEntry[]): NewEntry[] {
  const have = new Map<string, Entry[]>();
  for (const e of existing) {
    for (const key of new Set([identity(e), identity(e, e.was ?? e.title)])) have.set(key, [...(have.get(key) ?? []), e]);
  }
  const used = new Set<string>();
  return incoming.filter((e) => {
    const match = have.get(identity(e))?.find((x) => !used.has(x.id));
    if (match) used.add(match.id);
    return !match;
  });
}

/** Adds imported lists to the ones there are. A list with the same name only gains what it lacks. */
export function mergeLists(have: CustomList[], incoming: ImportedList[], newId: () => string): CustomList[] {
  const next = have.map((l) => ({ ...l, items: [...l.items] }));
  for (const l of incoming) {
    let target = next.find((x) => x.name.toLowerCase() === l.name.toLowerCase());
    if (!target) next.push((target = { id: newId(), name: l.name, ranked: l.ranked, items: [] }));
    for (const x of l.items) if (!target.items.some((y) => sameTitle(x, y) || groupOf(x) === formerGroup(y))) target.items.push({ ...x, id: newId() });
  }
  return next;
}
