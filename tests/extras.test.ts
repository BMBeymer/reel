import assert from 'node:assert/strict';
import test from 'node:test';
import { awaitingService, planReleases } from '../src/plan.ts';
import { buildReview, reviewText } from '../src/review.ts';
import { followed, nextUp, type ShowInfo } from '../src/shows.ts';
import type { Entry } from '../src/types.ts';

let n = 0;
const e = (title: string, more: Partial<Entry> = {}): Entry => ({ id: String(n), seq: n++, list: 'watched', kind: 'movie', title, ...more });
const ep = (title: string, season: number, episode: number, watched: string, more: Partial<Entry> = {}) =>
  e(title, { kind: 'tv', season, episode, watched, ...more });

test('release alerts are for bold titles that are still to come', () => {
  const want = (title: string, release: string, priority = true) => e(title, { list: 'watch', release, priority });
  const list = [want('Later', '2027-02-01'), want('Today', '2026-12-24'), want('Plain', '2027-01-01', false), want('Past', '2026-01-01')];
  const at = (hour: number) => planReleases(list, new Date(2026, 11, 24, hour)).map((a) => a.date);
  assert.deepEqual(at(8), ['2026-12-24', '2027-02-01']);
  assert.deepEqual(at(9), ['2027-02-01']);
  assert.equal(planReleases(Array.from({ length: 90 }, () => want('x', '2027-01-01')), new Date(2026, 11, 24)).length, 60);
  assert.equal(planReleases([want('NYE', '2027-01-01')], new Date(2026, 11, 31, 20)).length, 1);
});

test('streaming alerts skip what is unreleased or already streaming', () => {
  const base = { list: 'watch', priority: true, tmdb: 1 } as const;
  const rows = [e('Out', { ...base, release: '2026-01-01' }), e('Soon', { ...base, release: '2027-01-01' }), e('On', { ...base, service: 'Hulu' }), e('No match', { ...base, tmdb: undefined })];
  assert.deepEqual(awaitingService(rows, '2026-12-24').map((x) => x.title), ['Out']);
});

test('next episodes go from the furthest one, even after a rewatch', () => {
  const rows = [ep('Shrinking', 3, 11, '2026-04-09'), ep('Shrinking', 1, 1, '2026-08-18', { rewatch: true }), ep('Below', 1, 6, '2026-10-14')];
  assert.deepEqual(followed(rows).map((s) => [s.entry.title, s.season, s.episode]), [['Below', 1, 6], ['Shrinking', 3, 11]]);
});

test('what comes next', () => {
  const info: ShowInfo = {
    checked: 0, ended: false, services: [],
    seasons: [{ number: 1, episodes: 8 }, { number: 2, episodes: 10 }],
    last: { season: 2, episode: 3 }, next: { season: 2, episode: 4, release: '2027-01-07' },
  };
  const next = (season: number, episode: number, i: ShowInfo | undefined = info, today = '2026-12-24') => nextUp({ season, episode }, i, today);
  assert.deepEqual(next(1, 7), { state: 'ready', season: 1, episode: 8 });
  assert.deepEqual(next(1, 8), { state: 'ready', season: 2, episode: 1 });
  assert.deepEqual(next(2, 3), { state: 'soon', season: 2, episode: 4, release: '2027-01-07' });
  assert.equal(next(2, 3, info, '2027-01-07').state, 'ready');
  assert.deepEqual(next(2, 4), { state: 'soon', season: 2, episode: 5 });
  assert.deepEqual(next(2, 10), { state: 'done', ended: false });
  assert.equal(nextUp({ season: 2, episode: 3 }, undefined, '2026-12-24').state, 'unmatched');
  // Some seasons list only the episodes that have aired.
  assert.equal(next(2, 3, { ...info, seasons: [{ number: 2, episodes: 3 }] }).state, 'soon');
});

test('year in review', () => {
  const rows = [
    e('A', { rating: 4, watched: '2026-01-02', year: 2026 }), e('A', { rating: 4.5, watched: '2026-02-02', year: 2026, rewatch: true }),
    e('B', { rating: 2, watched: '2026-02-03' }), e('Old', { rating: 5, watched: '2025-02-03' }), e('Want', { list: 'watch' }),
    ep('S', 1, 1, '2026-02-04', { rating: 3 }), ep('S', 1, 2, '2026-02-04', { rating: 4 }), ep('S', 1, 3, '2026-02-04', { rating: 4 }),
    ep('Few', 1, 1, '2026-02-04', { rating: 5 }),
  ];
  const r = buildReview(rows, '2026');
  const get = (t: string) => r.sections.find((s) => s.title.startsWith(t))!.lines.map((l) => `${l.text}=${l.value}`);
  assert.deepEqual(get('Totals').slice(0, 5), ['Movies=3', 'Episodes=4', 'Shows=2', 'Rewatches ↺=1', 'Average movie rating=3.50★']);
  assert.deepEqual(get('Top movies'), ['A=4.5★', 'B=2★']);
  assert.deepEqual(get('Top shows'), ['S=3.67★']);
  assert.deepEqual(get('By month'), ['January=1', 'February=6']);
  assert.ok(!r.sections.some((s) => s.title.includes('service')) && reviewText(r).startsWith('My 2026 in review'));
});
