import assert from 'node:assert/strict';
import test from 'node:test';
import { fitsTime, leftText, noteGone, pickable, pickOfDay, planHome, readLink, worthAdding } from '../src/insights.ts';
import type { ShowInfo } from '../src/shows.ts';
import type { Entry } from '../src/types.ts';

const T = '2026-12-24';
const e = (title: string, more: Partial<Entry> = {}): Entry => ({ id: title, seq: 0, list: 'watch', kind: 'movie', title, year: 2026, ...more });
const on = (title: string, ...services: string[]) => e(title, { services, service: services[0] });

test('a title that leaves a service is marked until it is back or two months pass', () => {
  const old = e('x', { tmdb: 1, checked: 5, services: ['Netflix', 'Hulu'] });
  const gone = noteGone(old, ['Hulu'], T);
  assert.deepEqual(gone, [{ service: 'Netflix', date: T }]);
  const marked = { ...old, services: ['Hulu'], gone };
  assert.equal(leftText(marked, ['Netflix'], T), 'Left Netflix 12.24');
  assert.equal(leftText(marked, ['Hulu'], T), '');
  assert.deepEqual(noteGone(marked, ['Hulu'], '2027-01-10'), gone);
  assert.equal(noteGone(marked, ['Hulu', 'Netflix'], '2027-01-10'), undefined);
  assert.equal(noteGone(marked, ['Hulu'], '2027-03-10'), undefined);
  // Services typed in the notes were never checked, so nothing left.
  assert.equal(noteGone({ ...old, checked: undefined }, [], T), undefined);
  assert.equal(noteGone({ ...old, tmdb: undefined }, [], T), undefined);
});

test('services worth adding', () => {
  const rows = [
    on('a', 'Netflix', 'Hulu'), on('b', 'Hulu'), on('c', 'Hulu', 'Mubi'), { ...on('d', 'Mubi'), priority: true }, on('g', 'Mubi'),
    { ...on('soon', 'Hulu'), release: '2027-01-01' }, { ...on('seen', 'Hulu'), list: 'watched' as const },
    ...[1, 2].map((episode) => ({ ...on('Show', 'Hulu'), id: `s${episode}`, kind: 'tv' as const, season: 1, episode })),
  ];
  assert.deepEqual(worthAdding(rows, ['Netflix'], T).map((w) => [w.service, w.titles.map((x) => x.title)]), [['Mubi', ['d', 'c', 'g']], ['Hulu', ['b', 'c', 'Show']]]);
  assert.deepEqual(worthAdding(rows, ['Netflix', 'Hulu', 'Mubi'], T), []);
});

test('pick by time', () => {
  assert.deepEqual([99, 100, 0, undefined].map((minutes) => fitsTime({ minutes }, 100)), [true, false, false, false]);
  assert.ok(fitsTime({}, undefined));
  assert.deepEqual(pickable([on('a', 'Hulu'), on('b', 'Mubi'), e('c')], ['Hulu'], T).map((x) => x.id), ['a']);
});

test('the pick stays all day and changes the next', () => {
  const pool = Array.from({ length: 12 }, (_, i) => on(`m${i}`, 'Hulu'));
  const days = Array.from({ length: 28 }, (_, i) => `2027-02-${String(i + 1).padStart(2, '0')}`);
  const picks = days.map((d) => pickOfDay(pool, d)!.id);
  assert.ok(new Set(picks).size >= 8);
  assert.ok(picks.filter((p, i) => p === picks[i - 1]).length <= 2);
  assert.deepEqual(days.map((d) => pickOfDay([...pool].reverse(), d)!.id), picks);
  assert.equal(pickOfDay([...pool, { ...on('gold', 'Hulu'), priority: true }], T)!.id, 'gold');
  assert.equal(pickOfDay([], T), undefined);
});

test('what the widgets show on the coming days', () => {
  const info: ShowInfo = { checked: 0, ended: false, services: ['Netflix', 'Hulu'], seasons: [{ number: 1, episodes: 8 }], last: { season: 1, episode: 3 }, next: { season: 1, episode: 4, release: '2026-12-26' } };
  const seen = (title: string, tmdb: number, episode: number, more: Partial<Entry> = {}) => e(title, { list: 'watched', kind: 'tv', season: 1, episode, tmdb, watched: `2026-12-0${tmdb}`, ...more });
  const rows = [seen('A', 1, 3), seen('B', 2, 2), seen('C', 3, 1), seen('D', 4, 1), seen('E', 5, 1), seen('Off', 6, 1), { ...on('Film', 'Hulu'), minutes: 98, priority: true }];
  const infos = { 1: info, 2: info, 3: info, 4: info, 5: info, 6: info };
  const days = planHome(rows, infos, ['Hulu'], ['tv|off|'], T);
  assert.equal(days.length, 14);
  assert.deepEqual(days[0].pick, { title: 'Film', detail: 'Hulu  98 min', gold: true, url: 'reel://pick/Film' });
  assert.deepEqual(days[0].next.rows.map((r) => r.title), planHome(rows.filter((r) => r.title !== 'Off'), infos, ['Hulu'], [], T)[0].next.rows.map((r) => r.title));
  assert.deepEqual([days[0].next.more, days[2].next.more], ['and 1 more', 'and 2 more']);
  const only = planHome([seen('A', 1, 3)], infos, ['Hulu'], [], T);
  assert.deepEqual([only[0].next.rows, only[2].next.rows], [[{ title: 'A 1.4', detail: '12.26' }], [{ title: 'A 1.4', detail: 'Hulu' }]]);
  // iOS cannot store a missing value.
  const holes = (x: unknown): boolean => x === undefined || x === null || (typeof x === 'object' && Object.values(x).some(holes));
  assert.ok(!holes([days, planHome([], {}, [], [], T)]));
});

test('widget links', () => {
  assert.deepEqual(readLink('reel://pick/a-b%20c'), { to: 'pick', id: 'a-b c' });
  assert.deepEqual(readLink('reel://next'), { to: 'next' });
  assert.equal(readLink('https://example.com/pick'), undefined);
});
