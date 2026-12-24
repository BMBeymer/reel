import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { expandYear, formatRating, parseShortDate, shelfOf, shortDate, whereText } from '../src/format.ts';
import { mergeLists, onlyNew, parseNotes, writeNotes } from '../src/notes.ts';
import { shortServices } from '../src/services.ts';
import type { Entry, NewEntry } from '../src/types.ts';

const save = (list: NewEntry[]): Entry[] => list.map((e, i) => ({ ...e, id: String(i), seq: i }));
const one = (line: string, head = 'Watched') => parseNotes(`Media 2026\n${head}\n${line}`, 2026).entries[0];

test('watched lines', () => {
  assert.deepEqual(one('\t3.\tHells Kitchen 24.12 (26)(2.5*)(1.5)'), {
    list: 'watched', kind: 'tv', title: 'Hells Kitchen', season: 24, episode: 12,
    year: 2026, rating: 2.5, watched: '2026-01-05',
  });
  assert.equal(one('The Cabin In The Woods (11)(1.12)').rating, undefined);
  assert.equal(one('The Task (11)(.5*)(1.20)').rating, 0.5);
  assert.equal(one('Jaws 2 (78)(2.5*)(4.4)').year, 1978);
  assert.equal(one('Abbott 5.11 (3*)(1.22)').episode, 11);
  assert.equal(one('Scary Movie 3 (03)2*)(8.15)').rating, 2);
  assert.equal(one('Pitch Black (00) (3*)(7.2)').title, 'Pitch Black');
  assert.equal(one('Collision Course (ES)(26)(2.5*)(11.4)').region, 'ES');
  assert.deepEqual([one('M3GAN 2.0 (25)(2.5*)(1.26)').kind, one('77. 96 Minutes (25)(2.5*)(1.31)').title], ['movie', '96 Minutes']);
});

test('to watch lines', () => {
  const pc = one('Minions & Monsters (26)(PC)*', 'To watch (available):');
  assert.deepEqual([pc.list, pc.service, pc.priority, pc.shelf], ['watch', 'Peacock', true, 'available']);
  const hp = one('Harry Potter 1.1 (26)(M)(12.25)', 'Coming Soon 2026:');
  assert.deepEqual([hp.release, hp.service, hp.kind], ['2026-12-25', 'HBO Max', 'tv']);
  assert.equal(one('Hope (26)*', 'Out/ Unavailable: ').shelf, 'out');
});

test('other notes are skipped, never imported', () => {
  const r = parseNotes('Media 2026\nWatched\n880. A\nEggs\nCall back (3-4 times)\nBuy milk (2)');
  assert.deepEqual([r.entries.length, r.skipped.length], [0, 4]);
});

test('a release date turns into a service once it is out', () => {
  const e = save([one('Harry Potter 1.1 (26)(M)(12.25)', 'Coming Soon 2026:')])[0];
  assert.deepEqual([shelfOf(e, '2026-12-24'), whereText(e, '2026-12-24')], ['soon', '12.25']);
  assert.deepEqual([shelfOf(e, '2026-12-25'), whereText(e, '2026-12-25')], ['available', 'HBO Max']);
});

test('formatting', () => {
  assert.deepEqual([0, 0.5, 3, 4.5].map(formatRating), ['0*', '.5*', '3*', '4.5*']);
  assert.equal(shortDate('2025-12-22', 2026), '12.22.25');
  assert.equal(parseShortDate('12/22/25'), '2025-12-22');
  assert.equal(parseShortDate('2.30', 2026), undefined);
  assert.deepEqual([expandYear(27, 2026), expandYear(77, 2026)], [2027, 1977]);
  assert.deepEqual(shortServices(['Amazon Prime Video with Ads', 'Amazon Prime Video', 'Netflix', 'Sundance Now Amazon Channel']), ['Netflix', 'Prime', 'Sundance Now']);
});

test('importing twice adds nothing, and real repeats survive', () => {
  const text = 'Media 2026\nWatched\nFrom 1.4 (26)(3*)(6.10)\nFrom 1.4 (26)(3*)(6.10)';
  const first = onlyNew([], parseNotes(text).entries);
  assert.equal(first.length, 2);
  assert.equal(onlyNew(save(first), parseNotes(text).entries).length, 0);
});

test('rewatches, whole shows and custom lists survive an export', () => {
  const entries = save([
    { list: 'watched', kind: 'movie', title: 'Prisoners', year: 2013, watched: '2026-12-16', rewatch: true, note: 'Sam (from work) said\nwatch it' },
    { list: 'watch', kind: 'tv', title: 'Beef', year: 2023, shelf: 'out' },
  ]);
  const lists = [{
    id: 'a', name: 'Godzilla movies ranked', ranked: true,
    items: [
      { id: '1', kind: 'movie' as const, title: 'Godzilla Minus One', year: 2023, rewatch: true },
      { id: '2', kind: 'tv' as const, title: 'Monarch' },
      { id: '3', kind: 'movie' as const, title: 'Godzilla 1.0', year: 2024 },
    ],
  }];
  const back = parseNotes(writeNotes(entries, lists, '2026-12-24'), 2026);
  assert.deepEqual(back.skipped, []);
  assert.deepEqual([back.entries[0].rewatch, back.entries[1].kind], [true, 'tv']);
  assert.deepEqual([back.entries[0].note, back.entries[1].note], ['Sam (from work) said watch it', undefined]);
  let n = 0;
  const merged = mergeLists([], back.lists, () => String(n++));
  assert.deepEqual(merged[0].items.map((x) => [x.title, x.kind, !!x.rewatch]), [
    ['Godzilla Minus One', 'movie', true], ['Monarch', 'tv', false], ['Godzilla 1.0', 'movie', false],
  ]);
  assert.equal(merged[0].ranked, true);
  assert.equal(mergeLists(merged, back.lists, () => 'x')[0].items.length, 3);
});

// Optional: point NOTES_FILE at a real export to check that nothing is lost.
const file = process.env.NOTES_FILE;
test('a real list survives import and export', { skip: !file || !existsSync(file) }, () => {
  const { entries, skipped } = parseNotes(readFileSync(file!, 'utf8'), 2026);
  const w = entries.filter((e) => e.list === 'watched');
  console.log(w.length, 'watched,', entries.length - w.length, 'to watch, skipped:', skipped);
  const again = parseNotes(writeNotes(save(entries), [], '2026-12-24'), 2026);
  const key = ({ shelf, ...e }: NewEntry) => JSON.stringify(Object.entries(e).sort());
  assert.deepEqual(again.entries.map(key).sort(), entries.map(key).sort());
  assert.deepEqual(again.skipped, []);
});
