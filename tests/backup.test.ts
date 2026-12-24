import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { listBackups, pack, saveBackup, unpack, type Store } from '../src/backup.ts';
import { parseNotes } from '../src/notes.ts';

const fake = () => {
  const map = new Map<string, string>();
  const store: Store = { sync: () => true, keys: () => [...map.keys()], get: (k) => map.get(k) ?? null, set: (k, v) => void map.set(k, v), remove: (k) => void map.delete(k) };
  return { map, store };
};
const day = (n: number, hour = 12) => new Date(2026, 11, n, hour).getTime();
const make = (n: number) => ({ entries: Array.from({ length: n }, (_, i) => ({ title: `Amélie ↺ ${i}` })), lists: [] });

test('a backup comes back the same', () => {
  assert.deepEqual(unpack(pack(make(3), 1)), make(3));
  assert.throws(() => unpack('1|2|3|nonsense'));
});

test('one a day is kept, up to a point', () => {
  const { store } = fake();
  saveBackup(store, 'a', make(50), day(1, 9));
  saveBackup(store, 'a', make(51), day(1, 10));
  assert.deepEqual(listBackups(store).map((b) => b.entries), [51]);
  for (let d = 2; d <= 12; d++) saveBackup(store, 'a', make(50 + d), day(d));
  assert.deepEqual(listBackups(store).map((b) => b.entries), [62, 61, 60, 59, 58, 57, 56]);
});

test('a big loss or another phone never replaces a good backup', () => {
  const { store } = fake();
  saveBackup(store, 'a', make(100), day(1, 9));
  saveBackup(store, 'a', make(5), day(1, 10));
  saveBackup(store, 'b', make(1), day(1, 11));
  assert.deepEqual(listBackups(store).map((b) => b.entries), [1, 5, 100]);
});

test("a new phone's daily copies leave the old phone's backup alone", () => {
  const { store } = fake();
  saveBackup(store, 'old', make(900), day(1));
  for (let d = 2; d <= 20; d++) saveBackup(store, 'new', make(d), day(d));
  assert.equal(listBackups(store).at(-1)!.entries, 900);
  assert.equal(listBackups(store).length, 8);
});

const file = process.env.NOTES_FILE;
test('a real list fits many times over', { skip: !file || !existsSync(file) }, () => {
  const entries = parseNotes(readFileSync(file!, 'utf8'), 2026).entries.map((e, i) => ({ ...e, id: `m${i}-${Math.random().toString(36).slice(2, 12)}`, seq: i, tmdb: 1000 + ((i * 7919) % 900000), checked: 1.7e12 + i * 997, services: ['Netflix', 'Hulu'], titled: true, was: e.title }));
  const size = pack({ entries, lists: [] }, 1).length;
  console.log(entries.length, 'entries take', Math.round(size / 1000), 'KB of 1000');
  assert.ok(size < 250_000);
});
