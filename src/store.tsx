import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { syncReleases, tellStreaming } from './alerts';
import { backups, backUp, cloudReady, lastHere, readBackup } from './cloud';
import type { Contents, Saved } from './backup';
import type { Sort } from './filter';
import { formerGroup, groupOf, sameTitle, servicesOf, todayISO } from './format';
import { noteGone } from './insights';
import { ENTRIES, readKey, writeKey } from './keys';
import { mergeLists, onlyNew } from './notes';
import { findExact, getServices, getStatus, getTitle } from './tmdb';
import type { CustomList, Entry, ImportedList, ListItem, NewEntry, NewItem, Profile } from './types';

const LISTS = 'lists.v1';
const SORTS = 'sorts.v1';
const PROFILE = 'profile.v1';
const HIDDEN = 'shows.hidden.v1';
/** What Pick for me remembered before there was a profile. */
const OLD_CHOICES = 'random.v1';
const NO_PROFILE: Profile = { name: '', icon: '', services: [] };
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
  link: (entry: Entry, tmdb: number, title: string) => Promise<void>;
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
  matchAll: () => Promise<{ matched: number; renamed: number; left: number }>;
  /** True for something on the to watch list marked as particularly interested. */
  isInterested: (item: Pick<ListItem, 'kind' | 'title' | 'year' | 'tmdb'>) => boolean;
  profile: Profile;
  setProfile: (change: Partial<Profile>) => void;
  /** Shows left out of next episodes, by `groupOf`. */
  hidden: string[];
  setHidden: (keys: string[]) => void;
  cloud: boolean;
  lastBackup?: Saved;
  listCloud: () => Saved[];
  backUpNow: () => Promise<void>;
  restore: (key: string) => Promise<void>;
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
  const [profile, setProfileState] = useState(NO_PROFILE);
  const [hidden, setHiddenState] = useState<string[]>([]);
  const [cloud, setCloud] = useState(false);
  const [lastBackup, setLastBackup] = useState<Saved>();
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
      try {
        const raw = await AsyncStorage.getItem(PROFILE);
        const services = raw ? [] : JSON.parse((await AsyncStorage.getItem(OLD_CHOICES)) ?? '[]');
        setProfileState({ ...NO_PROFILE, services, ...JSON.parse(raw ?? '{}') });
        setHiddenState(JSON.parse((await AsyncStorage.getItem(HIDDEN)) ?? '[]'));
      } catch {
        // Preferences only. They can be chosen again.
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

  /** Uses TMDB's title, and remembers the old one. */
  const rename = (title: string) => (e: { title: string; was?: string }) => ({
    title,
    was: e.was ?? (e.title === title ? undefined : e.title),
  });

  /** Links every entry of the same title and names them as TMDB does, then fills in services and dates. */
  const link = useCallback(
    async (entry: Entry, tmdb: number, title: string) => {
      const group = groupOf(entry);
      const inGroup = (e: Entry) => groupOf(e) === group;
      const ids = new Set(current.current.filter(inGroup).map((e) => e.id));
      patch(inGroup, (e) => ({ ...rename(title)(e), tmdb, titled: true, checked: undefined }));
      const listed = (x: ListItem) => groupOf(x) === group;
      if (currentLists.current.some((l) => l.items.some(listed))) {
        commitLists(
          currentLists.current.map((l) => ({
            ...l,
            items: l.items.map((x) => (listed(x) ? { ...x, ...rename(title)(x), tmdb } : x)),
          })),
        );
      }
      const mine = (e: Entry) => ids.has(e.id) && e.tmdb === tmdb;
      const services = await getServices(apiKey, entry.kind, tmdb);
      patch((e) => mine(e) && e.list === 'watched', () => ({ service: services[0], services }));
      for (const e of current.current.filter((x) => mine(x) && x.list === 'watch')) {
        const status = await getStatus(apiKey, e);
        patch((x) => x.id === e.id, () => ({ ...status, checked: Date.now() }));
      }
    },
    [apiKey, patch, commitLists],
  );

  const matchAll = useCallback(async () => {
    const groups = new Map<string, Entry>();
    // Titles matched before the app took TMDB's names, or by an older build.
    const untitled = new Map<string, Entry>();
    const known = new Map<string, Entry>();
    for (const e of current.current) {
      if (!e.tmdb) groups.set(groupOf(e), e);
      else if (!e.titled) untitled.set(`${e.kind}#${e.tmdb}`, e);
      const former = e.tmdb && formerGroup(e);
      if (former) known.set(former, e);
    }
    const total = groups.size + untitled.size;
    let done = 0;
    let matched = 0;
    let renamed = 0;
    setProgress({ done, total });
    const step = () => setProgress({ done: ++done, total });
    try {
      await pool([...untitled.values()], async (e) => {
        const title = (await getTitle(apiKey, e.kind, e.tmdb!)) ?? e.title;
        const same = (x: { kind: string; tmdb?: number }) => x.kind === e.kind && x.tmdb === e.tmdb;
        if (current.current.some((x) => same(x) && !x.titled && x.title !== title)) renamed++;
        patch((x) => same(x) && !x.titled, (x) => ({ ...rename(title)(x), titled: true }));
        if (currentLists.current.some((l) => l.items.some((x) => same(x) && x.title !== title))) {
          commitLists(
            currentLists.current.map((l) => ({ ...l, items: l.items.map((x) => (same(x) ? { ...x, ...rename(title)(x) } : x)) })),
          );
        }
        step();
      });
      await pool([...groups.entries()], async ([group, e]) => {
        // A short name that was matched by hand before means the same thing now.
        const before = known.get(group);
        const found = before ? { id: before.tmdb!, title: before.title } : await findExact(apiKey, e);
        if (found) {
          await link(e, found.id, found.title);
          matched++;
        }
        step();
      });
    } finally {
      setProgress(undefined);
    }
    return { matched, renamed, left: groups.size - matched };
  }, [apiKey, link, patch, commitLists]);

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
      (e) => e.list === 'watch' && e.tmdb && (!e.services || e.minutes === undefined || Date.now() - (e.checked ?? 0) > DAY),
    );
    const found: { entry: Entry; service: string }[] = [];
    refreshing.current = true;
    pool(stale, async (e) => {
      const status = await getStatus(apiKey, e, true);
      patch((x) => x.id === e.id && x.tmdb === e.tmdb, (x) => ({ ...status, gone: noteGone(x, status.services!, todayISO()), checked: Date.now() }));
      if (e.priority && e.checked && !servicesOf(e).length && status.service) found.push({ entry: e, service: status.service });
    })
      .catch(() => {}) // Offline: the saved details stay, and it tries again next time.
      .then(() => tellStreaming(found))
      .catch(() => {})
      .finally(() => {
        refreshing.current = false;
      });
  }, [ready, apiKey, patch, tick]);

  const interested = useMemo(() => entries.filter((e) => e.list === 'watch' && e.priority), [entries]);
  const isInterested = useCallback(
    (x: Pick<ListItem, 'kind' | 'title' | 'year' | 'tmdb'>) => interested.some((e) => sameTitle(e, x)),
    [interested],
  );

  const setProfile = useCallback((change: Partial<Profile>) => {
    setProfileState((old) => {
      const next = { ...old, ...change };
      AsyncStorage.setItem(PROFILE, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  const setHidden = useCallback((keys: string[]) => {
    setHiddenState(keys);
    AsyncStorage.setItem(HIDDEN, JSON.stringify(keys)).catch(() => {});
  }, []);

  // The TMDB key is left out: it stays in this phone's keychain.
  const contents = useRef<Contents>({ entries: [], lists: [] });
  contents.current = { entries, lists, sorts, profile, hidden };
  const listCloud = useCallback(() => backups(), []);
  const backUpNow = useCallback(async () => {
    if (!loaded.current) throw new Error('Your lists are not open yet.');
    const saved = await backUp(contents.current);
    if (saved) setLastBackup(saved);
  }, []);
  useEffect(() => {
    if (!ready) return;
    setCloud(cloudReady());
    lastHere().then((b) => b && setLastBackup(b), () => {});
  }, [ready, tick]);
  // A few seconds after the last change, or right away when the app is put aside.
  const waiting = useRef(false);
  useEffect(() => {
    if (!ready || !loaded.current) return;
    waiting.current = true;
    const run = () => {
      if (!waiting.current) return;
      waiting.current = false;
      backUpNow().catch(() => {});
    };
    const timer = setTimeout(run, 5000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') run();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [ready, entries, lists, sorts, profile, hidden, backUpNow]);

  const restore = useCallback(
    async (key: string) => {
      const saved = readBackup(key);
      await backUp(contents.current, true);
      loaded.current = true;
      commit(saved.entries as Entry[]);
      commitLists(saved.lists as CustomList[]);
      if (saved.sorts) {
        setSorts({ ...FIRST_SORTS, ...(saved.sorts as Sorts) });
        AsyncStorage.setItem(SORTS, JSON.stringify(saved.sorts)).catch(() => {});
      }
      if (saved.profile) setProfile(saved.profile as Profile);
      if (Array.isArray(saved.hidden)) setHidden(saved.hidden);
    },
    [commit, commitLists, setProfile, setHidden],
  );

  const setApiKey = useCallback(async (key: string) => {
    await writeKey(key);
    setKey(key);
  }, []);

  const value = useMemo(
    () => ({
      ready, problem, entries, apiKey, progress, setApiKey, add, importNew, update, remove, link, matchAll,
      arrange, markRewatches, today, tick, sorts, setSort, lists,
      createList, updateList, removeList, addToList, isInterested, profile, setProfile, hidden, setHidden, cloud, lastBackup, listCloud, backUpNow, restore, factsOf,
    }),
    [ready, problem, entries, apiKey, progress, setApiKey, add, importNew, update, remove, link, matchAll,
      arrange, markRewatches, today, tick, sorts, setSort, lists,
      createList, updateList, removeList, addToList, isInterested, profile, setProfile, hidden, setHidden, cloud, lastBackup, listCloud, backUpNow, restore, factsOf],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
