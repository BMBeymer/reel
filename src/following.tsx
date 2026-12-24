import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { showOnHome } from './home';
import { planHome } from './insights';
import { followed, type Followed, type ShowInfo } from './shows';
import { pool, useLibrary } from './store';
import { getShowInfo } from './tmdb';

const SHOWS = 'shows.v2';
const FRESH = 12 * 60 * 60 * 1000;

type Infos = Record<string, ShowInfo>;
export const VIEWS = ['Titles', 'Next episodes'] as const;
export type View = (typeof VIEWS)[number];

type Following = { shows: Followed[]; infos?: Infos; busy: boolean; problem?: string; view: View; setView: (v: View) => void };
const Context = createContext<Following | null>(null);
export const useFollowing = () => useContext(Context)!;

/** What TMDB says about the shows being watched, for the next episodes and the widgets. */
export function FollowingProvider({ children }: { children: ReactNode }) {
  const { ready, entries, apiKey, today, tick, hidden, profile } = useLibrary();
  const [infos, setInfos] = useState<Infos>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [view, setView] = useState<View>('Titles');
  const running = useRef(false);
  /** Which shows were asked about since the app was last opened, so a failing one is not asked again and again. */
  const tried = useRef(new Map<number, number>());
  const shows = useMemo(() => followed(entries), [entries]);
  const ids = useMemo(() => shows.map((s) => s.entry.tmdb).filter((x): x is number => !!x), [shows]);

  useEffect(() => {
    (async () => {
      try {
        setInfos(JSON.parse((await AsyncStorage.getItem(SHOWS)) ?? '{}'));
      } catch {
        setInfos({}); // Only a copy of what TMDB said; it is fetched again.
      }
    })();
  }, []);

  const loaded = !!infos;
  useEffect(() => {
    if (!infos || !apiKey || running.current) return;
    const stale = ids.filter((id) => tried.current.get(id) !== tick && Date.now() - (infos[id]?.checked ?? 0) > FRESH);
    if (!stale.length) return;
    running.current = true;
    for (const id of stale) tried.current.set(id, tick);
    setBusy(true);
    setProblem(undefined);
    const got: Infos = {};
    pool(stale, async (id) => {
      try {
        got[id] = await getShowInfo(apiKey, id);
      } catch (e) {
        setProblem((e as Error).message);
      }
    }).then(() => {
      running.current = false;
      setBusy(false);
      setInfos((old) => {
        const next = { ...old, ...got };
        AsyncStorage.setItem(SHOWS, JSON.stringify(next)).catch(() => {});
        return next;
      });
    });
  }, [loaded, ids, apiKey, tick, busy]);

  // The widgets follow the lists, a moment after they stop changing.
  const sent = useRef('');
  useEffect(() => {
    if (!ready || !infos) return;
    const timer = setTimeout(() => {
      try {
        const days = planHome(entries, infos, profile.services, hidden, today);
        const text = JSON.stringify(days);
        if (text === sent.current) return;
        showOnHome(days);
        sent.current = text;
      } catch {
        // The app works the same without its widgets.
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [ready, entries, infos, profile.services, hidden, today]);

  const value = useMemo(() => ({ shows, infos, busy, problem, view, setView }), [shows, infos, busy, problem, view]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
