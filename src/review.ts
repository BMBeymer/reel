import { formatRating, groupOf, REWATCH } from './format.ts';
import type { Entry } from './types.ts';

export type Line = { text: string; value: string };
export type Review = { year: string; sections: { title: string; lines: Line[] }[] };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TOP = 10;
/** Fewer rated episodes than this say little about a show. */
const ENOUGH = 3;

export const reviewYears = (entries: Entry[]) =>
  [...new Set(entries.filter((e) => e.list === 'watched' && e.watched).map((e) => e.watched!.slice(0, 4)))].sort().reverse();

const mean = (rows: Entry[]) => {
  const rated = rows.filter((e) => e.rating !== undefined);
  return rated.length ? rated.reduce((n, e) => n + e.rating!, 0) / rated.length : undefined;
};
const averageText = (n: number | undefined) => (n === undefined ? '' : `${n.toFixed(2)}*`);

export function buildReview(entries: Entry[], year: string): Review {
  const rows = entries.filter((e) => e.list === 'watched' && e.watched?.startsWith(year));
  const movies = rows.filter((e) => e.kind === 'movie');
  const episodes = rows.filter((e) => e.kind === 'tv');
  const shows = new Map<string, Entry[]>();
  for (const e of episodes) {
    const key = e.tmdb ? String(e.tmdb) : groupOf(e);
    shows.set(key, [...(shows.get(key) ?? []), e]);
  }
  const rewatches = rows.filter((e) => e.rewatch).length;

  // A movie seen twice counts once, with its best rating.
  const best = new Map<string, Entry>();
  for (const e of movies) {
    if (e.rating === undefined) continue;
    const old = best.get(groupOf(e));
    if (!old || e.rating > old.rating!) best.set(groupOf(e), e);
  }
  const ranked = [...best.values()].sort((a, b) => b.rating! - a.rating!);
  const rankedShows = [...shows.values()]
    .filter((s) => s.filter((e) => e.rating !== undefined).length >= ENOUGH)
    .sort((a, b) => mean(b)! - mean(a)! || b.length - a.length);

  const tally = (keys: string[]) => {
    const map = new Map<string, number>();
    for (const k of keys) map.set(k, (map.get(k) ?? 0) + 1);
    return map;
  };
  const perMonth = tally(rows.map((e) => e.watched!.slice(5, 7)));
  const perRating = tally(rows.filter((e) => e.rating !== undefined).map((e) => formatRating(e.rating!)));
  const perService = tally(rows.map((e) => e.service ?? '').filter(Boolean));

  const sections = [
    {
      title: 'Totals',
      lines: [
        { text: 'Movies', value: String(movies.length) },
        { text: 'Episodes', value: String(episodes.length) },
        { text: 'Shows', value: String(shows.size) },
        ...(rewatches ? [{ text: `Rewatches ${REWATCH}`, value: String(rewatches) }] : []),
        { text: 'Average movie rating', value: averageText(mean(movies)) },
        { text: 'Average episode rating', value: averageText(mean(episodes)) },
      ].filter((l) => l.value),
    },
    { title: 'Top movies', lines: ranked.slice(0, TOP).map((e) => ({ text: e.title, value: formatRating(e.rating!) })) },
    { title: 'Top shows, by average episode', lines: rankedShows.slice(0, TOP).map((s) => ({ text: s[0].title, value: averageText(mean(s)) })) },
    {
      title: 'Most watched shows, in episodes',
      lines: [...shows.values()].sort((a, b) => b.length - a.length).slice(0, 5).map((s) => ({ text: s[0].title, value: String(s.length) })),
    },
    { title: 'By month', lines: [...perMonth].sort().map(([m, n]) => ({ text: MONTHS[Number(m) - 1], value: String(n) })) },
    { title: 'By rating', lines: [...perRating].sort((a, b) => parseFloat(b[0]) - parseFloat(a[0])).map(([r, n]) => ({ text: r, value: String(n) })) },
    { title: 'By streaming service', lines: [...perService].sort((a, b) => b[1] - a[1]).map(([s, n]) => ({ text: s, value: String(n) })) },
  ];
  return { year, sections: sections.filter((s) => s.lines.length) };
}

export const reviewText = (r: Review) =>
  [`My ${r.year} in review`, ...r.sections.map((s) => [s.title, ...s.lines.map((l) => `${l.text}  ${l.value}`)].join('\n'))].join('\n\n');
