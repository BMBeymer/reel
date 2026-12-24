import { addDays, bestService, formerGroup, fullTitle, groupOf, servicesOf, shelfOf, shortDate } from './format.ts';
import { nextUp, followed, type ShowInfo } from './shows.ts';
import type { Entry, Gone } from './types.ts';

/** How long a title is marked after it leaves a service. */
const MARK_DAYS = 60;

/** What to remember when TMDB's list of services for a title changes. */
export function noteGone(old: Entry, services: string[], today: string): Gone[] | undefined {
  const kept = (old.gone ?? []).filter((g) => !services.includes(g.service) && g.date >= addDays(today, -MARK_DAYS));
  // Before the first check the services came from the notes, so nothing can be said to have left.
  const before = old.checked && old.tmdb ? (old.services ?? []) : [];
  const lost = before.filter((s) => !services.includes(s) && !kept.some((g) => g.service === s));
  const gone = [...kept, ...lost.map((service) => ({ service, date: today }))];
  return gone.length ? gone : undefined;
}

/** "Left Netflix 12.20", for services the person has. */
export function leftText(e: Entry, mine: string[], today: string): string {
  return (e.gone ?? [])
    .filter((g) => mine.includes(g.service))
    .map((g) => `Left ${g.service} ${shortDate(g.date, Number(today.slice(0, 4)))}`)
    .join(', ');
}

export type Worth = { service: string; titles: Entry[] };

/** Services the person does not have, by how many titles on the to watch list each would add. */
export function worthAdding(entries: Entry[], mine: string[], today: string): Worth[] {
  const found = new Map<string, Map<string, Entry>>();
  for (const e of entries) {
    if (e.list !== 'watch' || shelfOf(e, today) !== 'available') continue;
    const services = servicesOf(e);
    if (services.some((s) => mine.includes(s))) continue;
    for (const s of services) {
      const titles = found.get(s) ?? new Map<string, Entry>();
      // Several episodes of a show are one title.
      const key = groupOf(e);
      if (!titles.has(key) || e.priority) titles.set(key, e);
      found.set(s, titles);
    }
  }
  const liked = (w: Worth) => w.titles.filter((e) => e.priority).length;
  return [...found]
    .map(([service, titles]) => ({ service, titles: [...titles.values()].sort((a, b) => Number(!!b.priority) - Number(!!a.priority)) }))
    .sort((a, b) => b.titles.length - a.titles.length || liked(b) - liked(a) || a.service.localeCompare(b.service));
}

/** What can be picked tonight: out, and on a service the person has. */
export const pickable = (entries: Entry[], mine: string[], today: string) =>
  entries.filter(
    (e) => e.list === 'watch' && shelfOf(e, today) === 'available' && (!mine.length || servicesOf(e).some((s) => mine.includes(s))),
  );

/** Under this many minutes. A title of unknown length never fits. */
export const fitsTime = (e: Pick<Entry, 'minutes'>, limit: number | undefined) => !limit || (!!e.minutes && e.minutes < limit);

export const isHidden = (hidden: string[], e: Entry) => hidden.includes(groupOf(e)) || hidden.includes(formerGroup(e) ?? '-');

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * The same title all day, however often the list changes, and another one the next day.
 * Titles marked as particularly interested go first.
 */
export function pickOfDay(pool: Entry[], day: string): Entry | undefined {
  const first = pool.filter((e) => e.priority);
  const from = first.length ? first : pool;
  const top = (d: string, rows: Entry[]) =>
    rows.reduce<Entry | undefined>((best, e) => (!best || hash(d + e.id) > hash(d + best.id) ? e : best), undefined);
  const before = top(addDays(day, -1), from);
  return top(day, from.length > 1 ? from.filter((e) => e !== before) : from);
}

/** No value here may be missing: iOS cannot store an empty one. */
export type PickWidget = { title: string; detail: string; gold: boolean; url: string };
export type NextWidget = { rows: { title: string; detail: string }[]; more: string; url: string };
export type HomeDay = { date: string; pick: PickWidget; next: NextWidget };

const ROWS = 3;

/** What the Home Screen shows on each of the coming days, so it stays right while the app is closed. */
export function planHome(
  entries: Entry[], infos: Record<string, ShowInfo>, mine: string[], hidden: string[], today: string, days = 14,
): HomeDay[] {
  const shows = followed(entries).filter((s) => !isHidden(hidden, s.entry));
  const known = shows.some((s) => s.entry.tmdb && infos[s.entry.tmdb]);
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i);
    const e = pickOfDay(pickable(entries, mine, date), date);
    const ready: { title: string; detail: string }[] = [];
    const soon: { title: string; detail: string; release: string }[] = [];
    for (const show of shows) {
      const info = show.entry.tmdb ? infos[show.entry.tmdb] : undefined;
      if (!info) continue;
      const next = nextUp(show, info, date);
      if (next.state === 'done' || next.state === 'unmatched') continue;
      const title = `${show.entry.title} ${next.season}.${next.episode}`;
      if (next.state === 'ready') ready.push({ title, detail: bestService(info.services, mine) ?? '' });
      else if (next.release) soon.push({ title, detail: shortDate(next.release, Number(date.slice(0, 4))), release: next.release });
    }
    soon.sort((a, b) => a.release.localeCompare(b.release));
    const rows = [...ready, ...soon.map(({ title, detail }) => ({ title, detail }))].slice(0, ROWS);
    const left = ready.length - ROWS;
    return {
      date,
      pick: e
        ? {
            title: fullTitle(e),
            detail: [bestService(servicesOf(e).filter((s) => !mine.length || mine.includes(s)), mine), e.minutes ? `${e.minutes} min` : ''].filter(Boolean).join('  '),
            gold: !!e.priority,
            url: `reel://pick/${encodeURIComponent(e.id)}`,
          }
        : { title: 'Nothing to pick yet', detail: 'Titles on your services show up here.', gold: false, url: 'reel://pick' },
      next: {
        rows: rows.length ? rows : [{ title: known ? 'All caught up' : 'Match your shows to TMDB in Reel', detail: '' }],
        more: left > 0 ? `and ${left} more` : '',
        url: 'reel://next',
      },
    };
  });
}

/** Where a tap on a widget leads. */
export function readLink(url: string): { to: 'pick'; id: string } | { to: 'next' } | undefined {
  const m = /^reel:\/\/(pick|next)(?:\/([^?#]*))?/.exec(url);
  if (!m) return undefined;
  return m[1] === 'next' ? { to: 'next' } : { to: 'pick', id: decodeURIComponent(m[2] ?? '') };
}
