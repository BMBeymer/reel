import { addDays, todayISO } from './format';
import { shortServices } from './services';
import type { ShowInfo } from './shows';
import type { Entry } from './types';

/** Streaming services are looked up for this country. */
const REGION = 'US';
const BASE = 'https://api.themoviedb.org/3';

export type Title = {
  id: number;
  kind: 'movie' | 'tv';
  title: string;
  release?: string;
};
export type Details = Title & {
  overview: string;
  tagline?: string;
  runtime?: number;
  genres: string[];
  services: string[];
  cast: string[];
  seasons: { number: number; episodes: number }[];
};
export type Episode = { number: number; name: string; release?: string; minutes?: number };

export class TmdbError extends Error {}
class NotFound extends TmdbError {}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(key: string, path: string, params: Record<string, string> = {}, tries = 3): Promise<any> {
  const query = new URLSearchParams({ language: 'en-US', ...params });
  // A short key goes in the address; the long "read access token" goes in a header.
  const token = key.length > 40;
  if (!token) query.set('api_key', key);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}?${query}`, {
      headers: token ? { Authorization: `Bearer ${key}` } : {},
    });
  } catch {
    throw new TmdbError('Could not reach TMDB. Check your connection.');
  }
  if (res.status === 429 && tries > 0) {
    await wait(1000 * (Number(res.headers.get('retry-after')) || 2));
    return get(key, path, params, tries - 1);
  }
  if (res.status === 401) throw new TmdbError('TMDB did not accept the key.');
  if (res.status === 404) throw new NotFound('TMDB has no page for this.');
  if (!res.ok) throw new TmdbError(`TMDB had a problem (${res.status}). Try again later.`);
  return res.json();
}

function toTitle(r: any, kind?: 'movie' | 'tv'): Title | undefined {
  const k = kind ?? r.media_type;
  if (k !== 'movie' && k !== 'tv') return undefined;
  return {
    id: r.id,
    kind: k,
    title: k === 'movie' ? r.title : r.name,
    release: (k === 'movie' ? r.release_date : r.first_air_date) || undefined,
  };
}
const toTitles = (r: any, kind?: 'movie' | 'tv') =>
  (r.results as any[]).map((x) => toTitle(x, kind)).filter((x): x is Title => !!x?.title);

export const checkKey = (key: string) => get(key, '/configuration');

export type Page = { rows: Title[]; more: boolean };

const asPage = (r: any, kind?: 'movie' | 'tv'): Page => ({ rows: toTitles(r, kind), more: r.page < r.total_pages });

export const searchAll = async (key: string, query: string, page: number) =>
  asPage(await get(key, '/search/multi', { query, page: String(page), include_adult: 'false' }));

/** Coming soon loads four weeks at a time, starting tomorrow. */
const WEEKS = 4;
const LAST_WINDOW = 26;
export function soonWindow(page: number, today = todayISO()) {
  const from = addDays(today, 1 + (page - 1) * WEEKS * 7);
  return { from, to: addDays(from, WEEKS * 7 - 1) };
}

/** The best known movies and new shows in one four-week window, by date. */
async function comingSoon(key: string, page: number): Promise<Page> {
  const { from, to } = soonWindow(page);
  const common = { sort_by: 'popularity.desc', include_adult: 'false' };
  const movies = { ...common, 'primary_release_date.gte': from, 'primary_release_date.lte': to };
  const shows = { ...common, 'first_air_date.gte': from, 'first_air_date.lte': to };
  const [a, b, tv] = await Promise.all([
    get(key, '/discover/movie', { ...movies, page: '1' }),
    get(key, '/discover/movie', { ...movies, page: '2' }),
    get(key, '/discover/tv', { ...shows, page: '1' }),
  ]);
  const rows = [...toTitles(a, 'movie'), ...toTitles(b, 'movie'), ...toTitles(tv, 'tv')];
  rows.sort((x, y) => (x.release ?? '9').localeCompare(y.release ?? '9'));
  return { rows, more: page < LAST_WINDOW };
}

export const FEEDS = {
  Trending: async (key: string, page: number) => asPage(await get(key, '/trending/all/week', { page: String(page) })),
  Theaters: async (key: string, page: number) =>
    asPage(await get(key, '/movie/now_playing', { region: REGION, page: String(page) }), 'movie'),
  Soon: comingSoon,
  TV: async (key: string, page: number) => asPage(await get(key, '/tv/on_the_air', { page: String(page) }), 'tv'),
};
export type Feed = keyof typeof FEEDS;

function providers(r: any): string[] {
  const here = r?.results?.[REGION] ?? {};
  const list = [...(here.flatrate ?? []), ...(here.free ?? []), ...(here.ads ?? [])];
  return shortServices(list.map((p: any) => p.provider_name as string));
}

const serviceCache = new Map<string, Promise<string[]>>();

/** `fresh` asks again instead of using the answer from earlier. */
export function getServices(key: string, kind: 'movie' | 'tv', id: number, fresh = false): Promise<string[]> {
  const name = `${kind}/${id}`;
  let hit = fresh ? undefined : serviceCache.get(name);
  if (!hit) {
    hit = get(key, `/${name}/watch/providers`).then(providers);
    hit.catch(() => serviceCache.delete(name));
    serviceCache.set(name, hit);
  }
  return hit;
}

export async function getDetails(key: string, kind: 'movie' | 'tv', id: number): Promise<Details> {
  const r = await get(key, `/${kind}/${id}`, { append_to_response: 'credits,watch/providers' });
  return {
    ...toTitle(r, kind)!,
    overview: r.overview ?? '',
    runtime: r.runtime || undefined,
    genres: (r.genres ?? []).map((g: any) => g.name),
    services: providers(r['watch/providers']),
    cast: (r.credits?.cast ?? []).slice(0, 6).map((c: any) => c.name),
    seasons: (r.seasons ?? [])
      .filter((s: any) => s.season_number > 0)
      .map((s: any) => ({ number: s.season_number, episodes: s.episode_count })),
  };
}

const toSpot = (e: any) => (e ? { season: e.season_number, episode: e.episode_number } : undefined);

export async function getShowInfo(key: string, id: number): Promise<ShowInfo> {
  const r = await get(key, `/tv/${id}`, { append_to_response: 'watch/providers' });
  const next = toSpot(r.next_episode_to_air);
  return {
    checked: Date.now(),
    seasons: (r.seasons ?? [])
      .filter((s: any) => s.season_number > 0)
      .map((s: any) => ({ number: s.season_number, episodes: s.episode_count })),
    last: toSpot(r.last_episode_to_air),
    next: next && { ...next, release: r.next_episode_to_air.air_date || undefined },
    services: providers(r['watch/providers']),
    ended: r.status === 'Ended' || r.status === 'Canceled',
  };
}

export async function getSeason(key: string, id: number, season: number): Promise<Episode[]> {
  const r = await get(key, `/tv/${id}/season/${season}`);
  return (r.episodes ?? []).map((e: any) => ({
    number: e.episode_number,
    name: e.name,
    release: e.air_date || undefined,
    minutes: e.runtime || undefined,
  }));
}

/** Current release date, services and length for something on a list. */
export async function getStatus(key: string, e: Entry, fresh = false): Promise<Pick<Entry, 'release' | 'service' | 'services' | 'minutes'>> {
  const id = e.tmdb!;
  const services = await getServices(key, e.kind, id, fresh);
  const service = services[0];
  if (e.kind === 'tv' && e.season !== undefined) {
    const episodes = await getSeason(key, id, e.season).catch(() => []);
    const mine = episodes.find((x) => x.number === e.episode);
    return { service, services, release: mine?.release, minutes: (mine ?? episodes[0])?.minutes ?? 0 };
  }
  const r = await get(key, `/${e.kind}/${id}`);
  const minutes = r.runtime || r.episode_run_time?.[0] || r.last_episode_to_air?.runtime || 0;
  return { service, services, release: toTitle(r, e.kind)?.release, minutes };
}

/** Missing when TMDB has taken the page away or left the name out. */
export async function getTitle(key: string, kind: 'movie' | 'tv', id: number): Promise<string | undefined> {
  try {
    return toTitle(await get(key, `/${kind}/${id}`), kind)?.title || undefined;
  } catch (e) {
    if (e instanceof NotFound) return undefined;
    throw e;
  }
}

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^the /, '')
    .trim();

/** Finds a title only when the name is the same and just one result fits. */
export async function findExact(key: string, e: Entry): Promise<Title | undefined> {
  const r = await get(key, `/search/${e.kind}`, { query: e.title, include_adult: 'false' });
  const same = toTitles(r, e.kind).filter((t) => plain(t.title) === plain(e.title));
  const yearOf = (t: Title) => Number(t.release?.slice(0, 4) ?? 0);
  if (e.kind === 'tv') {
    const fits = same.filter((t) => t.release && (!e.year || yearOf(t) <= e.year));
    return fits.length === 1 ? fits[0] : undefined;
  }
  if (!e.year) return undefined;
  const exact = same.filter((t) => yearOf(t) === e.year);
  const near = same.filter((t) => Math.abs(yearOf(t) - e.year!) === 1);
  const fits = exact.length ? exact : near;
  return fits.length === 1 ? fits[0] : undefined;
}
