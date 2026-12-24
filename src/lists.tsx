import { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, SectionList, View } from 'react-native';
import type { ArrangeJob } from './arrange';
import { inMyOrder, matchesText, NO_FILTER, countFilters, parseBound, passes, sortRows, type Column, type Sort } from './filter';
import { FilterButton, FilterPanel } from './filters';
import { starText, fullTitle, REWATCH, servicesOf, shelfOf, shortDate, whereText, yearText } from './format';
import { byWatched } from './notes';
import type { Open } from './sheets';
import { useLibrary } from './store';
import { leftText } from './insights';
import type { Entry, Shelf } from './types';
import { Choices, DATE, Field, Heads, Label, Press, RATING, Row, T, WHERE, YEAR } from './ui';

export type TabProps = { open: Open; arrange: (job: ArrangeJob) => void };

const KINDS = ['All', 'Movies', 'TV'] as const;
type Kind = (typeof KINDS)[number];
const isKind = (e: Entry, kind: Kind) => kind === 'All' || (kind === 'TV') === (e.kind === 'tv');

export const Empty = ({ text }: { text: string }) => <T dim style={{ padding: 16 }}>{text}</T>;

/** Tapping the same column again turns it around. Names start at A, everything else at the top. */
export const nextSort = (sort: Sort, by: Column): Sort =>
  sort.by === by ? { by, desc: !sort.desc } : { by, desc: by !== 'title' };

export const servicesIn = (rows: Entry[]) => {
  const count = new Map<string, number>();
  for (const e of rows) for (const s of servicesOf(e)) count.set(s, (count.get(s) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).map(([name]) => name);
};

const LOG_HEADS = [
  { by: 'title', text: 'Title' },
  { by: 'year', text: 'Release\nyear', width: YEAR },
  { by: 'rating', text: 'Rating', width: RATING },
  { by: 'watched', text: 'Watch\ndate', width: DATE },
] satisfies { by: Column; text: string; width?: number }[];
export { LOG_HEADS };

const HEAD = 'head';
const yearOf = (e: Entry) => e.watched?.slice(0, 4) ?? 'No date';

export function Watched({ open, arrange }: TabProps) {
  const { entries, sorts, setSort, arrange: savePlaces } = useLibrary();
  const [kind, setKind] = useState<Kind>('All');
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<string>();
  const [filter, setFilter] = useState(NO_FILTER);
  const [showFilter, setShowFilter] = useState(false);
  const query = useDeferredValue(find);
  const sort = sorts.watched;

  const watched = useMemo(() => entries.filter((e) => e.list === 'watched').sort(byWatched).reverse(), [entries]);
  const years = useMemo(() => [...new Set(watched.map(yearOf))], [watched]);
  const services = useMemo(() => servicesIn(watched), [watched]);
  const year = picked && years.includes(picked) ? picked : years[0];
  // Searching or giving a watch date looks through every year.
  const allYears = !!query.trim() || !!parseBound(filter.watchedFrom, false) || !!parseBound(filter.watchedTo, true);

  const ordered = useMemo(() => {
    const rows = allYears ? watched : watched.filter((e) => yearOf(e) === year);
    return sort.by === 'mine' ? inMyOrder(rows, true) : sort.by === 'watched' ? (sort.desc ? rows : [...rows].reverse()) : sortRows(rows, sort);
  }, [watched, allYears, year, sort]);
  const rows = useMemo(
    () => ordered.filter((e) => isKind(e, kind) && matchesText(e, query) && passes(e, filter)),
    [ordered, kind, query, filter],
  );
  const arranged = watched.some((e) => e.pos !== undefined && yearOf(e) === year);

  const edit = () =>
    arrange({
      title: `Watched ${year}`,
      items: ordered.map((e) => ({ id: e.id, label: fullTitle(e), note: e.rating === undefined ? '' : starText(e.rating) })),
      onSave: (ids) => {
        savePlaces(ids);
        setSort('watched', { by: 'mine', desc: false });
      },
    });

  return (
    <FlatList
      data={[HEAD, ...rows] as (typeof HEAD | Entry)[]}
      keyExtractor={(e) => (e === HEAD ? HEAD : (e as Entry).id)}
      stickyHeaderIndices={[1]}
      initialNumToRender={20}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: 48 }}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: 16 }}>
          <Field value={find} onChangeText={setFind} placeholder="Find in watched" clearButtonMode="while-editing" />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Choices options={KINDS} value={kind} onChange={setKind} />
            <T dim>{rows.length}</T>
          </View>
          {years.length > 1 && !allYears && <Choices options={years} value={year} onChange={setPicked} />}
          <View style={{ flexDirection: 'row', gap: 20 }}>
            <FilterButton filter={filter} shown={showFilter} onPress={() => setShowFilter(!showFilter)} />
            {arranged && (
              <Press selected={sort.by === 'mine'} onPress={() => setSort('watched', sort.by === 'mine' ? { by: 'watched', desc: true } : { by: 'mine', desc: false })}>
                <T dim={sort.by !== 'mine'}>My order</T>
              </Press>
            )}
            <View style={{ flex: 1 }} />
            {!allYears && watched.length > 1 && <Press onPress={edit}><T>Edit order</T></Press>}
          </View>
          {showFilter && <FilterPanel watched filter={filter} onChange={setFilter} services={services} />}
        </View>
      }
      ListFooterComponent={
        rows.length ? undefined : (
          <Empty text={watched.length ? 'Nothing matches.' : 'Nothing here yet. Log something from Browse, or paste your notes in under More.'} />
        )
      }
      renderItem={({ item }) => {
        if (item === HEAD) return <Heads<Column> columns={LOG_HEADS} sort={sort} onSort={(by) => setSort('watched', nextSort(sort, by))} />;
        const e = item as Entry;
        return (
          <Row
            title={fullTitle(e) + (e.rewatch ? ` ${REWATCH}` : '')}
            cells={[
              { text: yearText(e), width: YEAR },
              { text: e.rating === undefined ? '' : starText(e.rating), width: RATING },
              { text: e.watched ? shortDate(e.watched, allYears ? undefined : Number(year)) : '', width: DATE },
            ]}
            onPress={() => open({ type: 'entry', entry: e })}
          />
        );
      }}
    />
  );
}

const SHELVES: [Shelf, string][] = [
  ['available', 'Available'],
  ['soon', 'Coming soon'],
  ['out', 'Not streaming yet'],
];

export function ToWatch({ open, arrange }: TabProps) {
  const { entries, sorts, setSort, arrange: savePlaces, today, profile } = useLibrary();
  const [kind, setKind] = useState<Kind>('All');
  const [find, setFind] = useState('');
  const [filter, setFilter] = useState(NO_FILTER);
  const [showFilter, setShowFilter] = useState(false);
  const query = useDeferredValue(find);
  const sort = sorts.watch;

  const all = useMemo(() => entries.filter((e) => e.list === 'watch').sort((a, b) => a.seq - b.seq), [entries]);
  const services = useMemo(() => servicesIn(all), [all]);
  const shelves = useMemo(() => {
    return SHELVES.map(([shelf, title]) => {
      let rows = all.filter((e) => shelfOf(e, today) === shelf);
      if (shelf === 'soon') rows.sort((a, b) => (a.release ?? '9').localeCompare(b.release ?? '9'));
      rows = sort.by === 'mine' ? inMyOrder(rows, false) : sortRows(rows, sort);
      return { title, rows, data: rows.filter((e) => isKind(e, kind) && matchesText(e, query) && passes(e, filter)) };
    });
  }, [all, sort, kind, query, filter, today]);

  const edit = (title: string, rows: Entry[]) =>
    arrange({
      title,
      items: rows.map((e) => ({ id: e.id, label: fullTitle(e), note: whereText(e, today, profile.services), gold: e.priority })),
      onSave: (ids) => {
        savePlaces(ids);
        setSort('watch', { by: 'mine', desc: false });
      },
    });

  return (
    <SectionList
      sections={shelves.filter((s) => s.data.length)}
      keyExtractor={(e) => e.id}
      initialNumToRender={20}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: 48 }}
      ListHeaderComponent={
        <View>
          <View style={{ paddingHorizontal: 16 }}>
            <Field value={find} onChangeText={setFind} placeholder="Find in to watch" clearButtonMode="while-editing" />
            <Choices options={KINDS} value={kind} onChange={setKind} />
            <View style={{ flexDirection: 'row', gap: 20 }}>
              <FilterButton filter={filter} shown={showFilter} onPress={() => setShowFilter(!showFilter)} />
              {sort.by !== 'mine' && <Press onPress={() => setSort('watch', { by: 'mine', desc: false })}><T dim>My order</T></Press>}
            </View>
            {showFilter && <FilterPanel watched={false} filter={filter} onChange={setFilter} services={services} />}
          </View>
          <Heads<Column>
            columns={[{ by: 'title', text: 'Title' }, { by: 'year', text: 'Release\nyear', width: YEAR }, { text: 'Streaming on\nor release date', width: WHERE }]}
            sort={sort}
            onSort={(by) => setSort('watch', nextSort(sort, by))}
          />
        </View>
      }
      ListEmptyComponent={
        <Empty text={query.trim() || kind !== 'All' || countFilters(filter) ? 'Nothing matches.' : 'Nothing here yet. Add something from Browse.'} />
      }
      renderSectionHeader={({ section }) => (
        <View style={{ paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <Label>{`${section.title}  ${section.data.length}`}</Label>
          {section.rows.length > 1 && <Press label={`Edit order of ${section.title}`} onPress={() => edit(section.title, section.rows)}><T>Edit order</T></Press>}
        </View>
      )}
      renderItem={({ item: e }) => (
        <Row
          title={fullTitle(e) + (e.rewatch ? ` ${REWATCH}` : '')}
          gold={e.priority}
          note={[leftText(e, profile.services, today), e.note].filter(Boolean).join('  ')}
          label={e.priority ? `${fullTitle(e)}, particularly interested, ${whereText(e, today, profile.services)}` : undefined}
          cells={[{ text: yearText(e), width: YEAR }, { text: whereText(e, today, profile.services), width: WHERE }]}
          onPress={() => open({ type: 'entry', entry: e })}
        />
      )}
    />
  );
}
