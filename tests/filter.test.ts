import assert from 'node:assert/strict';
import test from 'node:test';
import { countFilters, inMyOrder, move, NO_FILTER, parseBound, passes, sortRows } from '../src/filter.ts';
import type { Entry } from '../src/types.ts';

const e = (title: string, more: Partial<Entry> = {}): Entry => ({ id: title, seq: 0, list: 'watched', kind: 'movie', title, ...more });
const names = (rows: Entry[]) => rows.map((r) => r.title).join(' ');

test('range ends', () => {
  assert.equal(parseBound('2026', true), '2026-12-31');
  assert.equal(parseBound('2/2024', true), '2024-02-29');
  assert.equal(parseBound('6.1', false, 2026), '2026-06-01');
  assert.equal(parseBound('13/2026', false), undefined);
  assert.equal(parseBound('99', false), undefined);
});

test('filters', () => {
  const dune = e('Dune 3', { year: 2026, rating: 4, watched: '2026-12-18' });
  const with_ = (f: object) => passes(dune, { ...NO_FILTER, ...f });
  assert.ok(with_({ ratings: ['4★', '4.5★'] }) && !with_({ ratings: ['None'] }));
  assert.ok(with_({ releaseFrom: '2026' }) && !with_({ releaseTo: '2025' }));
  assert.ok(with_({ watchedFrom: '12/2026', watchedTo: '12.18.26' }) && !with_({ watchedTo: '12.17.26' }));
  assert.ok(!passes(e('No year'), { ...NO_FILTER, releaseFrom: '1990' }));
  assert.ok(with_({ watchedFrom: 'half typ' }));
  assert.equal(countFilters({ ...NO_FILTER, watchedFrom: '2026', watchedTo: '2026', rewatch: true }), 2);
});

test('sorting keeps blanks last both ways', () => {
  const rows = [e('b'), e('a', { rating: 2 }), e('c', { rating: 4.5 })];
  assert.equal(names(sortRows(rows, { by: 'rating', desc: true })), 'c a b');
  assert.equal(names(sortRows(rows, { by: 'rating', desc: false })), 'a c b');
  assert.equal(names(sortRows([e('The Bay'), e('Arco')], { by: 'title', desc: false })), 'Arco The Bay');
});

test('my order', () => {
  const rows = [e('new'), e('x', { pos: 1 }), e('y', { pos: 0 })];
  assert.equal(names(inMyOrder(rows, true)), 'new y x');
  assert.equal(names(inMyOrder(rows, false)), 'y x new');
  assert.deepEqual([move([1, 2, 3], 0, 2), move([1, 2, 3], 2, -5)], [[2, 3, 1], [3, 1, 2]]);
});
