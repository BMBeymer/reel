import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';

/** The bits of iCloud's key-value store this needs. It holds 1 MB in all. */
export type Store = {
  sync(): boolean;
  keys(): string[];
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
};
export type Saved = { key: string; at: number; entries: number; lists: number };
export type Contents = { entries: unknown[]; lists: unknown[]; [other: string]: unknown };

const PREFIX = 'b/';
const LIMIT = 900_000;
const KEEP = 6;
/** Losing more than this at once keeps the backup from before it. */
const BIG_LOSS = 20;

const toText = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const toBytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The front part can be read without unpacking the rest. */
export const pack = (c: Contents, at: number) =>
  `${at}|${c.entries.length}|${c.lists.length}|${toText(gzipSync(strToU8(JSON.stringify(c))))}`;

export function unpack(value: string): Contents {
  const c = JSON.parse(strFromU8(gunzipSync(toBytes(value.slice(value.lastIndexOf('|') + 1)))));
  if (!Array.isArray(c.entries) || !Array.isArray(c.lists)) throw new Error('This backup cannot be read.');
  return c;
}

function read(key: string, value: string | null): Saved | undefined {
  const [at, entries, lists] = (value ?? '').split('|', 3).map(Number);
  return at && entries >= 0 && lists >= 0 ? { key, at, entries, lists } : undefined;
}

/** Every backup in this iCloud account, newest first, from this phone and any other. */
export const listBackups = (store: Store): Saved[] =>
  store
    .keys()
    .filter((k) => k.startsWith(PREFIX))
    .map((k) => read(k, store.get(k)))
    .filter((x): x is Saved => !!x)
    .sort((a, b) => b.at - a.at);

const dayOf = (at: number) => new Date(at).toDateString();

/**
 * Saves over this phone's latest backup. The one before it is kept if it is from another
 * day or had many more titles. Other phones' backups are never written over.
 */
export function saveBackup(store: Store, install: string, c: Contents, at: number, keepOld = false): Saved {
  const latest = `${PREFIX}${install}/now`;
  const value = pack(c, at);
  if (value.length > LIMIT) throw new Error('Your lists have grown too big for iCloud backup. Export them as text instead.');
  const before = store.get(latest);
  const old = read(latest, before);
  if (before && old && (keepOld || dayOf(old.at) !== dayOf(at) || old.entries - c.entries.length > BIG_LOSS)) {
    store.set(`${PREFIX}${install}/${old.at}`, before);
  }
  // Make room first: this phone's oldest go when there are too many, anyone's when they do not fit.
  let room = LIMIT - value.length;
  let own = 0;
  listBackups(store)
    .filter((b) => b.key !== latest)
    .forEach((b) => {
      room -= store.get(b.key)!.length;
      const mine = b.key.startsWith(`${PREFIX}${install}/`);
      if (mine) own++;
      if ((mine && own > KEEP) || room < 0) store.remove(b.key);
    });
  store.set(latest, value);
  store.sync();
  return read(latest, value)!;
}
