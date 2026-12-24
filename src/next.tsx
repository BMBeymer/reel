import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SectionList, View } from 'react-native';
import { bestService, formerGroup, groupOf, servicesOf, shortDate, todayISO } from './format';
import { Empty, ToWatch, type TabProps } from './lists';
import { followed, nextUp, type Followed, type NextUp, type ShowInfo } from './shows';
import { pool, useLibrary } from './store';
import { getShowInfo } from './tmdb';
import type { Entry } from './types';
import { Choices, DATE, Heads, Label, Press, Row, T, WHERE } from './ui';

const SHOWS = 'shows.v2';
const FRESH = 12 * 60 * 60 * 1000;

const isHidden = (hidden: string[], e: Entry) => hidden.includes(groupOf(e)) || hidden.includes(formerGroup(e) ?? '-');

type Infos = Record<string, ShowInfo>;
type Item = { show: Followed; next: NextUp; info?: ShowInfo; hidden: boolean };

function NextEpisodes({ open }: TabProps) {
  const { entries, apiKey, today, tick, hidden, setHidden, profile } = useLibrary();
  const [infos, setInfos] = useState<Infos>();
  const [hiding, setHiding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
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

  // A show hidden under its old name stays hidden after TMDB's name is used.
  const toggle = (e: Entry) =>
    setHidden(isHidden(hidden, e) ? hidden.filter((x) => x !== groupOf(e) && x !== formerGroup(e)) : [...hidden, groupOf(e)]);

  const sections = useMemo(() => {
    const items: Item[] = shows
      .map((show) => {
        const info = show.entry.tmdb ? infos?.[show.entry.tmdb] : undefined;
        return { show, info, next: nextUp(show, info, today), hidden: isHidden(hidden, show.entry) };
      })
      // A matched show that has not been looked up yet would only be a guess.
      .filter((x) => (hiding || !x.hidden) && (x.info || !x.show.entry.tmdb));
    const pick = (state: NextUp['state']) => items.filter((x) => x.next.state === state);
    const soon = pick('soon').sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
    const done = pick('done');
    return [
      { title: 'Ready to watch', data: pick('ready') },
      { title: 'Coming up', data: soon },
      { title: 'Not matched to TMDB', note: apiKey ? 'Tap one to match it, and it will show whether there is another episode.' : 'Add your TMDB key under More to see whether there is another episode.', data: pick('unmatched') },
      { title: 'Caught up', count: done.length, data: showDone || hiding ? done : [] },
    ].filter((s) => s.data.length || s.count);
  }, [shows, infos, today, hidden, hiding, showDone, apiKey]);

  const press = ({ show, next, info }: Item) => {
    const e = show.entry;
    if (hiding) return toggle(e);
    if (next.state === 'unmatched' && apiKey) return open({ type: 'link', entry: e });
    if (next.state === 'ready' || next.state === 'unmatched') {
      return open({
        type: 'entry',
        entry: {
          list: 'watched', kind: 'tv', title: e.title, season: next.season, episode: next.episode, watched: todayISO(),
          year: next.season === show.season ? e.year : undefined, tmdb: e.tmdb, titled: e.titled, was: e.was, service: info?.services[0] ?? e.service, services: info?.services ?? e.services, rating: e.rating,
        },
      });
    }
    open({ type: 'title', title: { id: e.tmdb!, kind: 'tv', title: e.title } });
  };

  return (
    <SectionList
      sections={sections}
      keyExtractor={(x) => x.show.key}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingBottom: 48 }}
      ListHeaderComponent={
        <View>
          <View style={{ paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T dim style={{ flex: 1 }}>{hiding ? 'Tap a show to hide it or bring it back.' : busy ? 'Checking for new episodes' : (problem ?? 'Tap an episode to log it.')}</T>
            {!!shows.length && <Press onPress={() => setHiding(!hiding)}><T>{hiding ? 'Done' : 'Hide shows'}</T></Press>}
          </View>
          <Heads columns={[{ text: 'Next episode' }, { text: 'Last\nwatched', width: DATE }, { text: 'Streaming on\nor release date', width: WHERE }]} />
        </View>
      }
      ListEmptyComponent={infos && !busy ? <Empty text="Shows you have logged will be here, with the episode that comes next." /> : undefined}
      renderSectionHeader={({ section }) => (
        <View style={{ paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <Label>{`${section.title}  ${section.count ?? section.data.length}`}</Label>
            {!!section.count && !hiding && <Press label={showDone ? 'Fold caught up shows' : 'Show caught up shows'} onPress={() => setShowDone(!showDone)}><T>{showDone ? 'Hide' : 'Show'}</T></Press>}
          </View>
          {!!section.note && <T dim>{section.note}</T>}
        </View>
      )}
      renderItem={({ item: x }) => (
        <Row
          title={x.show.entry.title + (x.next.state === 'done' ? '' : ` ${x.next.season}.${x.next.episode}`) + (x.hidden ? '  (hidden)' : '')}
          cells={[{ text: x.show.watched ? shortDate(x.show.watched) : '', width: DATE }, { text: whereNext(x, profile.services), width: WHERE }]}
          onPress={() => press(x)}
        />
      )}
    />
  );
}

const dateOf = (x: Item) => ('release' in x.next && x.next.release) || '9';

function whereNext({ next, info, show }: Item, mine: string[]): string {
  if (next.state === 'done') return next.ended ? 'Finished' : 'No date yet';
  if (next.state === 'soon') return next.release ? shortDate(next.release) : 'No date yet';
  return bestService(info?.services ?? servicesOf(show.entry), mine) ?? '';
}

const VIEWS = ['Titles', 'Next episodes'] as const;

export function ToWatchTab(props: TabProps) {
  const [view, setView] = useState<(typeof VIEWS)[number]>('Titles');
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16 }}>
        <Choices options={VIEWS} value={view} onChange={setView} />
      </View>
      {view === 'Titles' ? <ToWatch {...props} /> : <NextEpisodes {...props} />}
    </View>
  );
}
