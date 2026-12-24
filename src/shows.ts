import { groupOf } from './format.ts';
import type { Entry } from './types.ts';

type Spot = { season: number; episode: number };
/** What TMDB says about a show, kept so the list opens quickly and offline. */
export type ShowInfo = {
  checked: number;
  seasons: { number: number; episodes: number }[];
  /** The newest episode that has aired. */
  last?: Spot;
  next?: Spot & { release?: string };
  services: string[];
  ended: boolean;
};

export type Followed = Spot & { key: string; entry: Entry; watched: string };

const after = (a: Spot, b: Spot) => a.season - b.season || a.episode - b.episode;

/** The furthest episode logged for each show, most recently watched show first. */
export function followed(entries: Entry[]): Followed[] {
  const shows = new Map<string, Followed>();
  for (const e of entries) {
    if (e.list !== 'watched' || e.kind !== 'tv' || !e.season || !e.episode) continue;
    const key = e.tmdb ? `tv#${e.tmdb}` : groupOf(e);
    const spot = { season: e.season, episode: e.episode };
    const old = shows.get(key);
    const watched = [old?.watched ?? '', e.watched ?? ''].sort()[1];
    if (!old || after(spot, old) > 0) shows.set(key, { ...spot, key, entry: e, watched });
    else old.watched = watched;
  }
  return [...shows.values()].sort((a, b) => b.watched.localeCompare(a.watched));
}

export type NextUp =
  | (Spot & { state: 'ready' | 'soon' | 'unmatched'; release?: string })
  | { state: 'done'; ended: boolean };

export function nextUp(at: Spot, info: ShowInfo | undefined, today: string): NextUp {
  const following = { season: at.season, episode: at.episode + 1 };
  // Without TMDB there is no telling whether the season goes on.
  if (!info) return { state: 'unmatched', ...following };
  const { next, last } = info;
  const exists = (s: Spot) =>
    (info.seasons.find((x) => x.number === s.season)?.episodes ?? 0) >= s.episode || (!!next && after(s, next) === 0);
  const spot = [following, { season: at.season + 1, episode: 1 }].find(exists);
  if (!spot) return { state: 'done', ended: info.ended };
  if (last && after(spot, last) <= 0) return { state: 'ready', ...spot };
  if (next && after(spot, next) === 0) {
    return { state: next.release && next.release <= today ? 'ready' : 'soon', ...spot, release: next.release };
  }
  return { state: 'soon', ...spot };
}
