import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { bestService, shortDate, todayISO } from './format';
import type { TabProps } from './lists';
import { useLibrary } from './store';
import { FEEDS, getServices, searchAll, soonWindow, type Feed, type Title } from './tmdb';
import { Action, Choices, Field, Heads, Row, T, WHERE, YEAR } from './ui';

const FEED_NAMES = Object.keys(FEEDS) as Feed[];
const KINDS = ['All', 'Movies', 'TV'] as const;

function TitleRow({ title: t, mark, bold, gold, onPress }: { title: Title; mark?: string; bold?: boolean; gold?: boolean; onPress: () => void }) {
  const { apiKey, profile } = useLibrary();
  const [services, setServices] = useState<string[]>([]);
  const upcoming = !!t.release && t.release > todayISO();
  useEffect(() => {
    let live = true;
    if (!upcoming) getServices(apiKey, t.kind, t.id).then((s) => live && setServices(s), () => {});
    return () => {
      live = false;
    };
  }, [apiKey, t.kind, t.id, upcoming]);
  return (
    <Row
      title={(mark === '✓' ? '✓ ' : '') + t.title + (mark && mark !== '✓' ? `  ${mark}` : '')}
      bold={bold}
      gold={gold}
      cells={[
        { text: t.release?.slice(0, 4), width: YEAR },
        { text: upcoming ? shortDate(t.release!) : bestService(services, profile.services), width: WHERE },
      ]}
      onPress={onPress}
    />
  );
}

type State = { rows: Title[]; page: number; more: boolean; busy: boolean; note?: string };
const START: State = { rows: [], page: 0, more: false, busy: true };

export function Results({
  query, feed, header, onPick, kind, chosen,
}: {
  query: string;
  feed?: Feed;
  header?: React.ReactElement;
  kind?: 'movie' | 'tv';
  onPick: (t: Title) => void;
  /** Marks titles that are already picked. Without it, titles on your lists are marked. */
  chosen?: (t: Title) => boolean;
}) {
  const { apiKey, entries } = useLibrary();
  const [state, setState] = useState(START);
  const text = query.trim();
  // Answers to an older search or feed are dropped.
  const turn = useRef(0);

  const known = useMemo(() => {
    const map = new Map<string, { text: string; bold?: boolean }>();
    for (const e of entries) {
      if (!e.tmdb) continue;
      const key = `${e.kind}${e.tmdb}`;
      if (e.list === 'watch') map.set(key, { text: '(on your list)', bold: e.priority });
      else if (!map.has(key)) map.set(key, { text: '(seen)' });
    }
    return map;
  }, [entries]);

  const load = async (page: number, mine: number) => {
    setState((s) => ({ ...s, busy: true, note: undefined }));
    try {
      const got = text ? await searchAll(apiKey, text, page) : feed ? await FEEDS[feed](apiKey, page) : { rows: [], more: false };
      if (turn.current !== mine) return;
      setState((s) => {
        const have = new Set(page > 1 ? s.rows.map((t) => `${t.kind}${t.id}`) : []);
        const fresh = got.rows.filter((t) => !have.has(`${t.kind}${t.id}`));
        return { rows: page > 1 ? [...s.rows, ...fresh] : fresh, page, more: got.more, busy: false };
      });
    } catch (e) {
      // What is already on screen stays, and the button tries the same page again.
      if (turn.current === mine) setState((s) => ({ ...s, busy: false, note: (e as Error).message }));
    }
  };

  useEffect(() => {
    const mine = ++turn.current;
    setState(START);
    if (!apiKey) return setState({ ...START, busy: false, note: 'Add your free TMDB key under More to browse and search.' });
    if (!text && !feed) return setState({ ...START, busy: false });
    const timer = setTimeout(() => load(1, mine), text ? 350 : 0);
    return () => clearTimeout(timer);
  }, [apiKey, text, feed]);

  const rows = kind ? state.rows.filter((t) => t.kind === kind) : state.rows;
  const soon = !text && feed === 'Soon';
  const span = soonWindow(state.page + 1);
  const note = state.note ?? (state.busy ? 'Loading' : !rows.length && (text || feed) ? 'Nothing found.' : undefined);

  return (
    <FlatList
      data={rows}
      keyExtractor={(t) => `${t.kind}${t.id}`}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: 48 }}
      ListHeaderComponent={header}
      ListFooterComponent={
        <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          {note && <T dim style={{ paddingVertical: 8 }}>{note}</T>}
          {!state.busy && !!apiKey && (state.more || (state.note && state.page === 0)) && (
            <Action
              title={state.page === 0 ? 'Try again' : soon ? `Show more, ${shortDate(span.from)} to ${shortDate(span.to)}` : 'Show more'}
              onPress={() => load(state.page + 1, turn.current)}
            />
          )}
        </View>
      }
      renderItem={({ item: t }) => {
        const have = known.get(`${t.kind}${t.id}`);
        return chosen ? (
          <TitleRow title={t} mark={chosen(t) ? '✓' : undefined} bold={chosen(t)} onPress={() => onPick(t)} />
        ) : (
          <TitleRow title={t} mark={have?.text} gold={have?.bold} onPress={() => onPick(t)} />
        );
      }}
    />
  );
}

export function Browse({ open }: TabProps) {
  const [find, setFind] = useState('');
  const [feed, setFeed] = useState<Feed>('Trending');
  const [kind, setKind] = useState<(typeof KINDS)[number]>('All');
  const mixed = !!find.trim() || feed === 'Trending' || feed === 'Soon';
  return (
    <Results
      query={find}
      feed={feed}
      kind={!mixed || kind === 'All' ? undefined : kind === 'TV' ? 'tv' : 'movie'}
      onPick={(title) => open({ type: 'title', title })}
      header={
        <View>
          <View style={{ paddingHorizontal: 16 }}>
            <Field value={find} onChangeText={setFind} placeholder="Search movies and TV" clearButtonMode="while-editing" returnKeyType="search" />
            {!find.trim() && <Choices options={FEED_NAMES} value={feed} onChange={setFeed} />}
            {mixed && <Choices options={KINDS} value={kind} onChange={setKind} />}
          </View>
          <Heads columns={[{ text: 'Title' }, { text: 'Release\nyear', width: YEAR }, { text: 'Streaming on\nor release date', width: WHERE }]} />
        </View>
      }
    />
  );
}
