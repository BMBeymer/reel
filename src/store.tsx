import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { syncReleases, tellStreaming } from './alerts';
import type { Sort } from './filter';
import { groupOf, sameTitle, todayISO } from './format';
import { ENTRIES, readKey, writeKey } from './keys';
import { mergeLists, onlyNew } from './notes';
import { findExact, getService, getStatus } from './tmdb';
import type { CustomList, Entry, ImportedList, ListItem, NewEntry, NewItem } from './types';

const LISTS = 'lists.v1';
const SORTS = 'sorts.v1';
const DAY = 24 * 60 * 60 * 1000;

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export type Sorts = { watched: Sort; watch: Sort };
const FIRST_SORTS: Sorts = { watched: { by: 'watched', desc: true }, watch: { by: 'mine', desc: false } };

/** What the watched log says about a title: its latest rating and date. Shows get their average rating. */
export type Facts = { rating?: number; watched?: string };

function buildFacts(entries: Entry[]) {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    if (e.list !== 'watched') continue;
    for (const key of [groupOf(e), e.tmdb && `${e.kind}#${e.tmdb}`]) {
      if (!key) continue;
      const g = groups.get(key);
      if (g) g.push(e);
      else groups.set(key, [e]);
    }
  }
  const facts = new Map<string, Facts>();
  for (const [key, group] of groups) {
    group.sort((a, b) => (b.watched ?? '').localeCompare(a.watched ?? '') || b.seq - a.seq);
    const rated = group.filter((e) => e.rating !== undefined);
    const average = rated.reduce((n, e) => n + e.rating!, 0) / rated.length;
    facts.set(key, {
      watched: group[0].watched,
      rating: !rated.length ? undefined : group[0].kind === 'tv' ? Math.round(average * 2) / 2 : rated[0].rating,
    });
  }
  return facts;
}

type Progress = { done: number; total: number };
type Library = {
  ready: boolean;
  problem?: string;
  entries: Entry[];
  apiKey: string;
  progress?: Progress;
  setApiKey: (key: string) => Promise<void>;
  add: (items: NewEntry[]) => void;
  importNew: (items: NewEntry[], lists: ImportedList[]) => number;
  update: (id: string, item: NewEntry) => void;
  remove: (id: string) => void;
  link: (entry: Entry, tmdb: number) => Promise<void>;
  /** Saves a hand-made order, given ids from top to bottom. */
  arrange: (ids: string[]) => void;
  markRewatches: (ids: string[]) => void;
  /** Today's date. It moves on when the app is opened on a new day. */
  today: string;
  /** Goes up each time the app comes to the front. */
  tick: number;
  sorts: Sorts;
  setSort: (which: keyof Sorts, sort: Sort) => void;
  lists: CustomList[];
  createList: (name: string) => string;
  updateList: (id: string, change: Partial<Omit<CustomList, 'id'>>) => void;
  removeList: (id: string) => void;
  addToList: (id: string, item: NewItem) => void;
  factsOf: (item: Pick<ListItem, 'kind' | 'title' | 'year' | 'tmdb'>) => Facts;
  matchAll: () => Promise<{ matched: number; left: number }>;
};

const Context = createContext<Library | null>(null);
export const useLibrary = () => useContext(Context)!;

export async function pool<T>(items: T[], work: (item: T) => Promise<void>) {
  const queue = [...items];
  const run = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  };
  await Promise.all(Array.from({ length: 5 }, run));
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [lists, setLists] = useState<CustomList[]>([]);
  const [today, setToday] = useState(todayISO);
  const [tick, setTick] = useState(0);
  const refreshing = useRef(false);
  const [sorts, setSorts] = useState(FIRST_SORTS);
  const [apiKey, setKey] = useState('');
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [progress, setProgress] = useState<Progress>();
  const current = useRef<Entry[]>([]);
  const currentLists = useRef<CustomList[]>([]);
  const loaded = useRef(false);
  const writing = useRef(Promise.resolve());

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(ENTRIES);
        current.current = raw ? JSON.parse(raw) : [];
        const rawLists = await AsyncStorage.getItem(LISTS);
        currentLists.current = rawLists ? JSON.parse(rawLists) : [];
        setEntries(current.current);
        setLists(currentLists.current);
        loaded.current = true;
      } catch {
        // Nothing is written after this, so whatever is stored stays as it is.
        setProblem('Your lists could not be opened. Nothing was changed. Close the app and open it again.');
      }
      try {
        setSorts({ ...FIRST_SORTS, ...JSON.parse((await AsyncStorage.getItem(SORTS)) ?? '{}') });
      } catch {
        // Only a preference; the usual order is fine.
      }
      setKey(await readKey().catch(() => ''));
      setReady(true);
    })();
  }, []);

  const write = useCallback((name: string, value: unknown) => {
    writing.current = writing.current
      .then(() => AsyncStorage.setItem(name, JSON.stringify(value)))
      .then(() => setProblem(undefined))
      .catch(() => setProblem('Your last change could not be saved. Check that your phone has free space.'));
  }, []);

  const commit = useCallback(
    (next: Entry[]) => {
      if (!loaded.current) return;
      current.current = next;
      setEntries(next);
      write(ENTRIES, next);
    },
    [write],
  );
  const commitLists = useCallback(
    (next: CustomList[]) => {
      if (!loaded.current) return;
      currentLists.current = next;
      setLists(next);
      write(LISTS, next);
    },
    [write],
  );

  const add = useCallback(
    (items: NewEntry[]) => {
      let seq = current.current.reduce((n, e) => Math.max(n, e.seq), 0);
      commit([...current.current, ...items.map((e) => ({ ...e, id: newId(), seq: ++seq }))]);
    },
    [commit],
  );

  const importNew = useCallback(
    (items: NewEntry[], incoming: ImportedList[]) => {
      const fresh = onlyNew(current.current, items);
      if (fresh.length) add(fresh);
      if (incoming.length) commitLists(mergeLists(currentLists.current, incoming, newId));
      return fresh.length;
    },
    [add, commitLists],
  );

  const patch = useCallback(
    (test: (e: Entry) => boolean, change: (e: Entry) => Partial<Entry>) =>
      commit(current.current.map((e) => (test(e) ? { ...e, ...change(e) } : e))),
    [commit],
  );

  const update = useCallback(
    (id: string, item: NewEntry) => {
      const old = current.current.find((e) => e.id === id);
      commit(current.current.map((e) => (e.id === id ? { ...item, id, seq: e.seq } : e)));
      // A corrected movie name or year carries over to custom lists.
      if (old?.kind === 'movie' && item.kind === 'movie' && groupOf(old) !== groupOf(item)) {
        commitLists(
          currentLists.current.map((l) => ({
            ...l,
            items: l.items.map((x) => (sameTitle(x, old) ? { ...x, title: item.title, year: item.year } : x)),
          })),
        );
      }
    },
    [commit, commitLists],
  );
  const arrange = useCallback(
    (ids: string[]) => {
      const place = new Map(ids.map((id, i) => [id, i]));
      patch((e) => place.has(e.id), (e) => ({ pos: place.get(e.id) }));
    },
    [patch],
  );
  const markRewatches = useCallback(
    (ids: string[]) => {
      const chosen = new Set(ids);
      patch((e) => chosen.has(e.id), () => ({ rewatch: true }));
    },
    [patch],
  );
  const setSort = useCallback(
    (which: keyof Sorts, sort: Sort) =>
      setSorts((old) => {
        const next = { ...old, [which]: sort };
        AsyncStorage.setItem(SORTS, JSON.stringify(next)).catch(() => {});
        return next;
      }),
    [],
  );

  const createList = useCallback(
    (name: string) => {
      const id = newId();
      commitLists([...currentLists.current, { id, name: name.trim(), ranked: /\brank/i.test(name), items: [] }]);
      return id;
    },
    [commitLists],
  );
  const updateList = useCallback(
    (id: string, change: Partial<Omit<CustomList, 'id'>>) =>
      commitLists(currentLists.current.map((l) => (l.id === id ? { ...l, ...change } : l))),
    [commitLists],
  );
  const removeList = useCallback(
    (id: string) => commitLists(currentLists.current.filter((l) => l.id !== id)),
    [commitLists],
  );
  const addToList = useCallback(
    (id: string, item: NewItem) =>
      commitLists(
        currentLists.current.map((l) =>
          l.id === id && !l.items.some((x) => sameTitle(x, item)) ? { ...l, items: [...l.items, { ...item, id: newId() }] } : l,
        ),
      ),
    [commitLists],
  );
  const facts = useMemo(() => buildFacts(entries), [entries]);
  const factsOf = useCallback(
    (x: Pick<ListItem, 'kind' | 'title' | 'year' | 'tmdb'>): Facts =>
      (x.tmdb && facts.get(`${x.kind}#${x.tmdb}`)) || facts.get(groupOf(x)) || {},
    [facts],
  );
  const remove = useCallback((id: string) => commit(current.current.filter((e) => e.id !== id)), [commit]);

  /** Links every entry of the same title, then fills in service and release date. */
  const link = useCallback(
    async (entry: Entry, tmdb: number) => {
      const group = groupOf(entry);
      const inGroup = (e: Entry) => groupOf(e) === group;
      patch(inGroup, () => ({ tmdb, checked: undefined }));
      const listed = (x: ListItem) => groupOf(x) === group && x.tmdb !== tmdb;
      if (currentLists.current.some((l) => l.items.some(listed))) {
        commitLists(
          currentLists.current.map((l) => ({ ...l, items: l.items.map((x) => (listed(x) ? { ...x, tmdb } : x)) })),
        );
      }
      const service = await getService(apiKey, entry.kind, tmdb);
      patch((e) => inGroup(e) && e.list === 'watched', () => ({ service }));
      for (const e of current.current.filter((x) => inGroup(x) && x.list === 'watch')) {
        const status = await getStatus(apiKey, e);
        patch((x) => x.id === e.id, () => ({ ...status, checked: Date.now() }));
      }
    },
    [apiKey, patch, commitLists],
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

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setToday(todayISO());
      setTick((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  // Release day alerts follow the list, a moment after it stops changing.
  useEffect(() => {
    if (!ready || !loaded.current) return;
    const timer = setTimeout(() => syncReleases(entries).catch(() => {}), 1500);
    return () => clearTimeout(timer);
  }, [ready, entries, today]);

  // Once a day, see whether anything on the list has come out or moved service.
  useEffect(() => {
    if (!ready || !apiKey || refreshing.current) return;
    const stale = current.current.filter(
      (e) => e.list === 'watch' && e.tmdb && Date.now() - (e.checked ?? 0) > DAY,
    );
    const found: { entry: Entry; service: string }[] = [];
    refreshing.current = true;
    pool(stale, async (e) => {
      const status = await getStatus(apiKey, e, true);
      patch((x) => x.id === e.id && x.tmdb === e.tmdb, () => ({ ...status, checked: Date.now() }));
      if (e.priority && e.checked && !e.service && status.service) found.push({ entry: e, service: status.service });
    })
      .catch(() => {}) // Offline: the saved details stay, and it tries again next time.
      .then(() => tellStreaming(found))
      .catch(() => {})
      .finally(() => {
        refreshing.current = false;
      });
  }, [ready, apiKey, patch, tick]);

  const setApiKey = useCallback(async (key: string) => {
    await writeKey(key);
    setKey(key);
  }, []);

  const value = useMemo(
    () => ({
      ready, problem, entries, apiKey, progress, setApiKey, add, importNew, update, remove, link, matchAll,
      arrange, markRewatches, today, tick, sorts, setSort, lists,
      createList, updateList, removeList, addToList, factsOf,
    }),
    [ready, problem, entries, apiKey, progress, setApiKey, add, importNew, update, remove, link, matchAll,
      arrange, markRewatches, today, tick, sorts, setSort, lists,
      createList, updateList, removeList, addToList, factsOf],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
