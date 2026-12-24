import { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, SectionList, View } from 'react-native';
import { formatRating, fullTitle, shelfOf, shortDate, todayISO, whereText } from './format';
import { byWatched } from './notes';
import type { Open } from './sheets';
import { useLibrary } from './store';
import type { Entry, Shelf } from './types';
import { Choices, Field, Label, Row, T } from './ui';

const KINDS = ['All', 'Movies', 'TV'] as const;
type Kind = (typeof KINDS)[number];

const fits = (e: Entry, kind: Kind, find: string) =>
  (kind === 'All' || (kind === 'TV') === (e.kind === 'tv')) &&
  fullTitle(e).toLowerCase().includes(find.trim().toLowerCase());

const Empty = ({ text }: { text: string }) => <T dim style={{ padding: 16 }}>{text}</T>;

export function Watched({ open }: { open: Open }) {
  const { entries } = useLibrary();
  const [kind, setKind] = useState<Kind>('All');
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<string>();
  const query = useDeferredValue(find);

  const watched = useMemo(() => entries.filter((e) => e.list === 'watched').sort(byWatched).reverse(), [entries]);
  const years = useMemo(() => [...new Set(watched.map((e) => e.watched?.slice(0, 4) ?? 'No date'))], [watched]);
  const year = picked && years.includes(picked) ? picked : years[0];
  // Searching looks through every year.
  const rows = useMemo(
    () => watched.filter((e) => fits(e, kind, query) && (query.trim() || (e.watched?.slice(0, 4) ?? 'No date') === year)),
    [watched, kind, query, year],
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={(e) => e.id}
      initialNumToRender={20}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: 24 }}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <Field value={find} onChangeText={setFind} placeholder="Find in watched" clearButtonMode="while-editing" />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Choices options={KINDS} value={kind} onChange={setKind} />
            <T dim>{rows.length}</T>
          </View>
          {years.length > 1 && !query.trim() && <Choices options={years} value={year} onChange={setPicked} />}
        </View>
      }
      ListEmptyComponent={
        <Empty text={watched.length ? 'Nothing matches.' : 'Nothing here yet. Log something from Browse, or paste your notes in under More.'} />
      }
      renderItem={({ item: e }) => (
        <Row
          title={fullTitle(e)}
          where={whereText(e)}
          rating={e.rating === undefined ? '' : formatRating(e.rating)}
          date={e.watched ? shortDate(e.watched, Number(year) || undefined) : ''}
          onPress={() => open({ type: 'entry', entry: e })}
        />
      )}
    />
  );
}

const SHELVES: [Shelf, string][] = [
  ['available', 'Available'],
  ['soon', 'Coming soon'],
  ['out', 'Not streaming yet'],
];

export function ToWatch({ open }: { open: Open }) {
  const { entries } = useLibrary();
  const [kind, setKind] = useState<Kind>('All');
  const [find, setFind] = useState('');
  const query = useDeferredValue(find);

  const sections = useMemo(() => {
    const today = todayISO();
    const list = entries.filter((e) => e.list === 'watch' && fits(e, kind, query)).sort((a, b) => a.seq - b.seq);
    return SHELVES.map(([shelf, title]) => {
      const data = list.filter((e) => shelfOf(e, today) === shelf);
      if (shelf === 'soon') data.sort((a, b) => (a.release ?? '9').localeCompare(b.release ?? '9'));
      return { title, data };
    }).filter((s) => s.data.length);
  }, [entries, kind, query]);

  return (
    <SectionList
      sections={sections}
      keyExtractor={(e) => e.id}
      initialNumToRender={20}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: 24 }}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: 16 }}>
          <Field value={find} onChangeText={setFind} placeholder="Find in to watch" clearButtonMode="while-editing" />
          <Choices options={KINDS} value={kind} onChange={setKind} />
        </View>
      }
      ListEmptyComponent={<Empty text={find ? 'Nothing matches.' : 'Nothing here yet. Add something from Browse.'} />}
      renderSectionHeader={({ section }) => (
        <View style={{ paddingHorizontal: 16 }}>
          <Label>{`${section.title}  ${section.data.length}`}</Label>
        </View>
      )}
      renderItem={({ item: e }) => (
        <Row
          columns={false}
          title={fullTitle(e) + (e.priority ? ' *' : '')}
          where={whereText(e)}
          onPress={() => open({ type: 'entry', entry: e })}
        />
      )}
    />
  );
}
