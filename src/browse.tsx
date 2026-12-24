import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { shortDate, shortYear, todayISO } from './format';
import type { Open } from './sheets';
import { useLibrary } from './store';
import { FEEDS, getService, searchAll, type Feed, type Title } from './tmdb';
import { Choices, Field, Row, T } from './ui';

const FEED_NAMES = Object.keys(FEEDS) as Feed[];

export function TitleRow({ title: t, onPress }: { title: Title; onPress: () => void }) {
  const { apiKey } = useLibrary();
  const [service, setService] = useState<string>();
  const upcoming = !!t.release && t.release > todayISO();
  useEffect(() => {
    let live = true;
    if (!upcoming) getService(apiKey, t.kind, t.id).then((s) => live && setService(s), () => {});
    return () => {
      live = false;
    };
  }, [apiKey, t.kind, t.id, upcoming]);
  const year = t.release ? shortYear(Number(t.release.slice(0, 4))) : '';
  return (
    <Row
      columns={false}
      title={t.title}
      where={upcoming ? shortDate(t.release!) : (service ?? year)}
      onPress={onPress}
    />
  );
}

export function Results({
  query, feed, header, onPick, kind,
}: {
  query: string;
  feed?: Feed;
  header?: React.ReactElement;
  kind?: 'movie' | 'tv';
  onPick: (t: Title) => void;
}) {
  const { apiKey } = useLibrary();
  const [state, setState] = useState<{ rows: Title[]; note?: string }>({ rows: [], note: 'Loading' });
  const text = query.trim();

  useEffect(() => {
    if (!apiKey) return setState({ rows: [], note: 'Add your free TMDB key under More to browse and search.' });
    let live = true;
    setState((s) => ({ rows: s.rows, note: 'Loading' }));
    const timer = setTimeout(
      async () => {
        try {
          const found = text ? await searchAll(apiKey, text) : feed ? await FEEDS[feed](apiKey) : [];
          const rows = kind ? found.filter((t) => t.kind === kind) : found;
          if (live) setState({ rows, note: rows.length ? undefined : 'Nothing found.' });
        } catch (e) {
          if (live) setState({ rows: [], note: (e as Error).message });
        }
      },
      text ? 350 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [apiKey, text, feed, kind]);

  return (
    <FlatList
      data={state.rows}
      keyExtractor={(t) => `${t.kind}${t.id}`}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: 24 }}
      ListHeaderComponent={header}
      ListEmptyComponent={<T dim style={{ padding: 16 }}>{state.note}</T>}
      renderItem={({ item }) => <TitleRow title={item} onPress={() => onPick(item)} />}
    />
  );
}

export function Browse({ open }: { open: Open }) {
  const [find, setFind] = useState('');
  const [feed, setFeed] = useState<Feed>('Trending');
  return (
    <Results
      query={find}
      feed={feed}
      onPick={(title) => open({ type: 'title', title })}
      header={
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <Field value={find} onChangeText={setFind} placeholder="Search movies and TV" clearButtonMode="while-editing" returnKeyType="search" />
          {!find.trim() && <Choices options={FEED_NAMES} value={feed} onChange={setFeed} />}
        </View>
      }
    />
  );
}
