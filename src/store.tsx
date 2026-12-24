import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { onlyNew } from './notes';
import { findExact, getService, getStatus } from './tmdb';
import type { Entry, NewEntry } from './types';

const ENTRIES = 'entries.v1';
const KEY = 'tmdb-key';
const DAY = 24 * 60 * 60 * 1000;

const readKey = () => (Platform.OS === 'web' ? AsyncStorage.getItem(KEY) : SecureStore.getItemAsync(KEY));
async function writeKey(key: string) {
  if (Platform.OS === 'web') return key ? AsyncStorage.setItem(KEY, key) : AsyncStorage.removeItem(KEY);
  return key ? SecureStore.setItemAsync(KEY, key) : SecureStore.deleteItemAsync(KEY);
}

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Movies are the same title when name and year agree; a show is one title across years. */
export const groupOf = (e: Pick<Entry, 'kind' | 'title' | 'year'>) =>
  `${e.kind}|${e.title.toLowerCase()}|${e.kind === 'movie' ? (e.year ?? '') : ''}`;

type Progress = { done: number; total: number };
type Library = {
  ready: boolean;
  problem?: string;
  entries: Entry[];
  apiKey: string;
  progress?: Progress;
  setApiKey: (key: string) => Promise<void>;
  add: (items: NewEntry[]) => void;
  importNew: (items: NewEntry[]) => number;
  update: (id: string, item: NewEntry) => void;
  remove: (id: string) => void;
  link: (entry: Entry, tmdb: number) => Promise<void>;
  matchAll: () => Promise<{ matched: number; left: number }>;
};

const Context = createContext<Library | null>(null);
export const useLibrary = () => useContext(Context)!;

async function pool<T>(items: T[], work: (item: T) => Promise<void>) {
  const queue = [...items];
  const run = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  };
  await Promise.all(Array.from({ length: 5 }, run));
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [apiKey, setKey] = useState('');
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [progress, setProgress] = useState<Progress>();
  const current = useRef<Entry[]>([]);
  const loaded = useRef(false);
  const writing = useRef(Promise.resolve());

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(ENTRIES);
        current.current = raw ? JSON.parse(raw) : [];
        setEntries(current.current);
        loaded.current = true;
      } catch {
        // Nothing is written after this, so whatever is stored stays as it is.
        setProblem('Your lists could not be opened. Nothing was changed. Close the app and open it again.');
      }
      setKey((await readKey().catch(() => '')) || '');
      setReady(true);
    })();
  }, []);

  const commit = useCallback((next: Entry[]) => {
    if (!loaded.current) return;
    current.current = next;
    setEntries(next);
    writing.current = writing.current
      .then(() => AsyncStorage.setItem(ENTRIES, JSON.stringify(next)))
      .then(() => setProblem(undefined))
      .catch(() => setProblem('Your last change could not be saved. Check that your phone has free space.'));
  }, []);

  const add = useCallback(
    (items: NewEntry[]) => {
      let seq = current.current.reduce((n, e) => Math.max(n, e.seq), 0);
      commit([...current.current, ...items.map((e) => ({ ...e, id: newId(), seq: ++seq }))]);
    },
    [commit],
  );

  const importNew = useCallback(
    (items: NewEntry[]) => {
      const fresh = onlyNew(current.current, items);
      if (fresh.length) add(fresh);
      return fresh.length;
    },
    [add],
  );

  const patch = useCallback(
    (test: (e: Entry) => boolean, change: (e: Entry) => Partial<Entry>) =>
      commit(current.current.map((e) => (test(e) ? { ...e, ...change(e) } : e))),
    [commit],
  );

  const update = useCallback(
    (id: string, item: NewEntry) =>
      commit(current.current.map((e) => (e.id === id ? { ...item, id, seq: e.seq } : e))),
    [commit],
  );
  const remove = useCallback((id: string) => commit(current.current.filter((e) => e.id !== id)), [commit]);

  /** Links every entry of the same title, then fills in service and release date. */
  const link = useCallback(
    async (entry: Entry, tmdb: number) => {
      const group = groupOf(entry);
      const inGroup = (e: Entry) => groupOf(e) === group;
      patch(inGroup, () => ({ tmdb, checked: undefined }));
      const service = await getService(apiKey, entry.kind, tmdb);
      patch((e) => inGroup(e) && e.list === 'watched', () => ({ service }));
      for (const e of current.current.filter((x) => inGroup(x) && x.list === 'watch')) {
        const status = await getStatus(apiKey, e);
        patch((x) => x.id === e.id, () => ({ ...status, checked: Date.now() }));
      }
    },
    [apiKey, patch],
  );

  const matchAll = useCallback(async () => {
    const groups = new Map<string, Entry>();
    for (const e of current.current) if (!e.tmdb) groups.set(groupOf(e), e);
    const total = groups.size;
    let done = 0;
    let matched = 0;
    setProgress({ done, total });
    try {
      await pool([...groups.values()], async (e) => {
        const id = await findExact(apiKey, e);
        if (id) {
          await link(e, id);
          matched++;
        }
        setProgress({ done: ++done, total });
      });
    } finally {
      setProgress(undefined);
    }
    return { matched, left: total - matched };
  }, [apiKey, link]);

  // Once a day, see whether anything on the list has come out or moved service.
  useEffect(() => {
    if (!ready || !apiKey) return;
    const stale = current.current.filter(
      (e) => e.list === 'watch' && e.tmdb && Date.now() - (e.checked ?? 0) > DAY,
    );
    pool(stale, async (e) => {
      const status = await getStatus(apiKey, e);
      patch((x) => x.id === e.id && x.tmdb === e.tmdb, () => ({ ...status, checked: Date.now() }));
    }).catch(() => {}); // Offline: the saved details stay, and it tries again next time.
  }, [ready, apiKey, patch]);

  const setApiKey = useCallback(async (key: string) => {
    await writeKey(key);
    setKey(key);
  }, []);

  const value = useMemo(
    () => ({
      ready, problem, entries, apiKey, progress, setApiKey, add, importNew, update, remove, link, matchAll,
    }),
    [ready, problem, entries, apiKey, progress, setApiKey, add, importNew, update, remove, link, matchAll],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
