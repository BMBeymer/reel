import assert from 'node:assert/strict';
import test from 'node:test';
import { drawNext, matchesText, NO_FILTER, passes } from '../src/filter.ts';
import { starText, whereText } from '../src/format.ts';
import { mergeLists, onlyNew, parseNotes, writeNotes } from '../src/notes.ts';
import type { Entry } from '../src/types.ts';

const e = (title: string, more: Partial<Entry> = {}): Entry => ({ id: title, seq: 0, list: 'watch', kind: 'movie', title, year: 2026, ...more });

test('stars', () => assert.deepEqual([0, 0.5, 3.5, 4].map(starText), ['0★', '.5★', '3.5★', '4★']));

test('interested titles are drawn first, and nothing repeats until all have come up', () => {
  const pool = [e('a'), e('b', { priority: true }), e('c'), e('d', { priority: true })];
  for (let run = 0; run < 50; run++) {
    let shown: string[] = [];
    let last: string | undefined;
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      const next = drawNext(pool, shown, last, Math.random)!;
      order.push(next.pick.id);
      [shown, last] = [next.shown, next.pick.id];
    }
    assert.deepEqual([order.slice(0, 2).sort(), order.slice(2, 4).sort()], [['b', 'd'], ['a', 'c']]);
    assert.notEqual(order[4], order[3]);
  }
  assert.equal(drawNext([], [], undefined, Math.random), undefined);
});

test('several services', () => {
  const both = e('x', { service: 'Netflix', services: ['Netflix', 'Hulu'] });
  assert.deepEqual([whereText(both, '2026-12-24'), whereText(both, '2026-12-24', ['Hulu'])], ['Netflix', 'Hulu']);
  assert.ok(passes(both, { ...NO_FILTER, services: ['Hulu'] }));
  assert.ok(!passes(e('y', { service: 'Netflix', services: [] }), { ...NO_FILTER, services: ['Netflix'] }));
  assert.deepEqual(parseNotes(writeNotes([both], [], '2026-12-24'), 2026).entries[0].services, ['Netflix', 'Hulu']);
});

test('the old notes still match after TMDB names are used', () => {
  const text = 'Media 2026\nWatched\nAbbott 5.9 (26)(3*)(1.9)\nAbbott 5.9 (26)(3*)(1.9)\nNew One (26)(3*)(1.9)';
  const found = parseNotes(text, 2026).entries;
  const saved = found.slice(0, 2).map((x, i): Entry => ({ ...x, id: String(i), seq: i, title: 'Abbott Elementary', was: 'Abbott' }));
  assert.deepEqual(onlyNew(saved, found).map((x) => x.title), ['New One']);
  assert.equal(onlyNew(saved, parseNotes(writeNotes(saved), 2026).entries).length, 0);
  assert.ok(matchesText(e('House of the Dragon', { was: 'HOTD' }), 'hotd'));
  const lists = [{ id: 'l', name: 'L', ranked: false, items: [{ id: 'i', kind: 'tv' as const, title: 'House of the Dragon', was: 'HOTD' }] }];
  assert.equal(mergeLists(lists, [{ name: 'L', ranked: false, items: [{ kind: 'tv', title: 'HOTD' }] }], () => 'n')[0].items.length, 1);
});

test('rewatch arrows from old and new exports both work', () => {
  for (const arrow of ['↻', '↺']) assert.equal(parseNotes(`Media 2026\nWatched\nUp (09)(${arrow})(1.9)`, 2026).entries[0].rewatch, true);
});
