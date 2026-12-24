import { useMemo, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { Results } from './browse';
import { sortRows, type Column, type Sort } from './filter';
import { starText, groupOf, REWATCH, sameTitle, shortDate, todayISO } from './format';
import { Empty, LOG_HEADS, nextSort, type TabProps } from './lists';
import { toItem } from './notes';
import { Body, confirmDelete, SheetHead, type SheetProps } from './sheets';
import { useLibrary } from './store';
import type { ListItem, NewItem } from './types';
import { Action, Choices, DATE, Field, Heads, Label, Press, RATING, Row, T, YEAR } from './ui';

const MINE: Sort = { by: 'mine', desc: false };

function NewList({ onCreated }: { onCreated: (id: string) => void }) {
  const { createList } = useLibrary();
  const [name, setName] = useState('');
  const create = () => {
    if (!name.trim()) return;
    onCreated(createList(name));
    setName('');
  };
  return (
    <View style={{ flexDirection: 'row', gap: 20, alignItems: 'center' }}>
      <Field value={name} onChangeText={setName} placeholder="New list, such as Favorite movies of 2026" returnKeyType="done" onSubmitEditing={create} style={{ flex: 1 }} />
      <Press onPress={create} disabled={!name.trim()}><T>Create</T></Press>
    </View>
  );
}

export function Lists({ open, arrange }: TabProps) {
  const { lists } = useLibrary();
  const [shown, setShown] = useState<string>();
  const list = lists.find((l) => l.id === shown);
  if (list) return <OneList key={list.id} id={list.id} open={open} arrange={arrange} onBack={() => setShown(undefined)} />;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48 }}>
      <NewList onCreated={setShown} />
      {!lists.length && <T dim style={{ marginTop: 16 }}>Make a list for anything: favorites of the year, a series ranked, movies for a certain mood.</T>}
      <View style={{ marginTop: 8 }}>
        {lists.map((l) => (
          <Press key={l.id} onPress={() => setShown(l.id)}>
            <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 9 }}>
              <T style={{ flex: 1 }}>{l.name}</T>
              <T dim>{l.items.length}</T>
            </View>
          </Press>
        ))}
      </View>
    </ScrollView>
  );
}

function OneList({ id, open, arrange, onBack }: TabProps & { id: string; onBack: () => void }) {
  const { lists, updateList, removeList, factsOf, isInterested } = useLibrary();
  const list = lists.find((l) => l.id === id)!;
  const [name, setName] = useState(list.name);
  const [sort, setSort] = useState(MINE);
  const rows = useMemo(
    () => sortRows(list.items.map((x, i) => ({ ...x, ...factsOf(x), place: i + 1 })), sort),
    [list.items, factsOf, sort],
  );
  const rename = () => (name.trim() ? updateList(id, { name: name.trim() }) : setName(list.name));

  return (
    <FlatList
      data={rows}
      keyExtractor={(x) => x.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: 48 }}
      ListHeaderComponent={
        <View>
          <View style={{ paddingHorizontal: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Press onPress={onBack}><T>All lists</T></Press>
              <Press onPress={() => open({ type: 'pick', list: id })}><T>Add titles</T></Press>
            </View>
            <Field accessibilityLabel="List name" value={name} onChangeText={setName} onBlur={rename} onSubmitEditing={rename} returnKeyType="done" style={{ fontSize: 22, lineHeight: 28 }} />
            <View style={{ flexDirection: 'row', gap: 20 }}>
              <Press selected={list.ranked} onPress={() => updateList(id, { ranked: !list.ranked })}><T dim={!list.ranked}>Numbered</T></Press>
              {sort.by !== 'mine' && <Press onPress={() => setSort(MINE)}><T dim>My order</T></Press>}
              <View style={{ flex: 1 }} />
              {rows.length > 1 && (
                <Press
                  onPress={() =>
                    arrange({
                      title: list.name,
                      ranked: list.ranked,
                      items: rows.map((x) => ({ id: x.id, label: x.title, note: x.rating === undefined ? '' : starText(x.rating), gold: isInterested(x) })),
                      onSave: (ids) => {
                        const by = new Map(list.items.map((x) => [x.id, x]));
                        updateList(id, { items: ids.map((i) => by.get(i)!) });
                        setSort(MINE);
                      },
                    })
                  }
                >
                  <T>Edit order</T>
                </Press>
              )}
            </View>
          </View>
          {!!rows.length && <Heads<Column> columns={LOG_HEADS} sort={sort} onSort={(by) => setSort(nextSort(sort, by))} />}
        </View>
      }
      ListEmptyComponent={<Empty text="Nothing in this list yet. Tap Add titles." />}
      ListFooterComponent={
        <View style={{ paddingHorizontal: 16, marginTop: 28 }}>
          <Action title="Delete list" onPress={() => confirmDelete(list.name, () => { onBack(); removeList(id); })} />
        </View>
      }
      renderItem={({ item: x }) => (
        <Row
          gold={isInterested(x)}
          title={(list.ranked ? `${x.place}. ` : '') + x.title + (x.rewatch ? ` ${REWATCH}` : '')}
          cells={[
            { text: x.year ? String(x.year) : '', width: YEAR },
            { text: x.rating === undefined ? '' : starText(x.rating), width: RATING },
            { text: x.watched ? shortDate(x.watched) : '', width: DATE },
          ]}
          onPress={() => open({ type: 'item', list: id, item: x.id })}
        />
      )}
    />
  );
}

/** One title inside a custom list. */
export function ItemSheet({ list: listId, item: itemId, open, back }: SheetProps & { list: string; item: string }) {
  const { lists, updateList, factsOf, entries, apiKey } = useLibrary();
  const list = lists.find((l) => l.id === listId);
  const item = list?.items.find((x) => x.id === itemId);
  if (!list || !item) return null;
  const facts = factsOf(item);
  const change = (rewatch: boolean) =>
    updateList(listId, { items: list.items.map((x) => (x.id === itemId ? { ...x, rewatch: rewatch || undefined } : x)) });
  const last = entries
    .filter((e) => e.list === 'watched' && sameTitle(e, item))
    .sort((a, b) => (b.watched ?? '').localeCompare(a.watched ?? '') || b.seq - a.seq)[0];
  return (
    <>
      <SheetHead left="Done" onLeft={back} />
      <Body>
        <T style={{ fontSize: 22, lineHeight: 28 }}>{item.title}</T>
        <T dim>{[item.year, facts.rating !== undefined && starText(facts.rating), facts.watched && `Watched ${shortDate(facts.watched)}`].filter(Boolean).join('  ')}</T>
        <Label>{`Rewatch ${REWATCH}`}</Label>
        <Choices options={['Yes', 'No']} value={item.rewatch ? 'Yes' : 'No'} onChange={(v) => change(v === 'Yes')} />
        <View style={{ marginTop: 16 }}>
          {last && <Action title="Open in watched" onPress={() => open({ type: 'entry', entry: last })} />}
          {!last && item.kind === 'movie' && (
            <Action title="Watched it" onPress={() => open({ type: 'entry', entry: { list: 'watched', kind: 'movie', title: item.title, year: item.year, tmdb: item.tmdb, watched: todayISO(), rewatch: item.rewatch } })} />
          )}
          {!!item.tmdb && !!apiKey && <Action title="Details" onPress={() => open({ type: 'title', title: { id: item.tmdb!, kind: item.kind, title: item.title } })} />}
          <Action title="Remove from this list" onPress={() => { back(); updateList(listId, { items: list.items.filter((x) => x.id !== itemId) }); }} />
        </View>
      </Body>
    </>
  );
}

/** Choose which custom lists a title is in. */
export function ToListSheet({ item, back }: SheetProps & { item: NewItem }) {
  const { lists, addToList, updateList } = useLibrary();
  const [rewatch, setRewatch] = useState(!!item.rewatch);
  const chosen = { ...item, rewatch: rewatch || undefined };
  const toggle = (id: string) => {
    const list = lists.find((l) => l.id === id)!;
    const there = list.items.some((x) => sameTitle(x, item));
    if (there) updateList(id, { items: list.items.filter((x) => !sameTitle(x, item)) });
    else addToList(id, chosen);
  };
  return (
    <>
      <SheetHead left="Done" onLeft={back} />
      <Body>
        <T style={{ fontSize: 22, lineHeight: 28 }}>{item.title}</T>
        <Label>{`Add it as a rewatch ${REWATCH}`}</Label>
        <Choices options={['Yes', 'No']} value={rewatch ? 'Yes' : 'No'} onChange={(v) => setRewatch(v === 'Yes')} />
        <Label>Lists</Label>
        {lists.map((l) => {
          const there = l.items.some((x) => sameTitle(x, item));
          return (
            <Press key={l.id} selected={there} onPress={() => toggle(l.id)}>
              <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 9 }}>
                <T style={{ flex: 1 }}>{l.name}</T>
                <T>{there ? 'Added' : ''}</T>
              </View>
            </Press>
          );
        })}
        <NewList onCreated={(id) => addToList(id, chosen)} />
      </Body>
    </>
  );
}

const SOURCES = ['Watched', 'To watch', 'TMDB'] as const;

/** Add many titles to one list. */
export function PickSheet({ list: listId, back }: SheetProps & { list: string }) {
  const { lists, entries, addToList, updateList, factsOf } = useLibrary();
  const [source, setSource] = useState<(typeof SOURCES)[number]>('Watched');
  const [kind, setKind] = useState<'Movies' | 'TV'>('Movies');
  const [find, setFind] = useState('');
  const [sort, setSort] = useState<Sort>({ by: 'rating', desc: true });
  const list = lists.find((l) => l.id === listId);

  const rows = useMemo(() => {
    const seen = new Map<string, ListItem & { rating?: number; watched?: string }>();
    for (const e of entries) {
      if (e.list !== (source === 'Watched' ? 'watched' : 'watch') || (e.kind === 'tv') !== (kind === 'TV')) continue;
      const key = groupOf(e);
      if (!seen.has(key)) seen.set(key, { ...toItem({ ...e, rewatch: undefined }), id: key, ...factsOf(e) });
    }
    const text = find.trim().toLowerCase();
    return sortRows([...seen.values()].filter((x) => x.title.toLowerCase().includes(text)), sort);
  }, [entries, source, kind, find, sort, factsOf]);

  if (!list) return null;
  const inList = (x: NewItem) => list.items.some((y) => sameTitle(x, y));
  const toggle = (x: NewItem) =>
    inList(x) ? updateList(listId, { items: list.items.filter((y) => !sameTitle(x, y)) }) : addToList(listId, x);

  const header = (
    <View>
      <View style={{ paddingHorizontal: 16 }}>
        <T style={{ fontSize: 22, lineHeight: 28 }}>{list.name}</T>
        <T dim>{`${list.items.length} in this list. Tap a title to add it, tap again to take it out.`}</T>
        <Choices options={SOURCES} value={source} onChange={setSource} />
        <Field value={find} onChangeText={setFind} placeholder={source === 'TMDB' ? 'Search movies and TV' : 'Find'} clearButtonMode="while-editing" />
        {source !== 'TMDB' && <Choices options={['Movies', 'TV'] as const} value={kind} onChange={setKind} />}
      </View>
      {source !== 'TMDB' && <Heads<Column> columns={LOG_HEADS} sort={sort} onSort={(by) => setSort(nextSort(sort, by))} />}
    </View>
  );
  return (
    <>
      <SheetHead left="Done" onLeft={back} />
      {source === 'TMDB' ? (
        <Results
          query={find}
          header={header}
          chosen={(t) => inList({ kind: t.kind, title: t.title, tmdb: t.id, year: t.release ? Number(t.release.slice(0, 4)) : undefined })}
          onPick={(t) => toggle({ kind: t.kind, title: t.title, tmdb: t.id, year: t.release ? Number(t.release.slice(0, 4)) : undefined })}
        />
      ) : (
        <FlatList
          data={rows}
          extraData={list}
          keyExtractor={(x) => x.id}
          initialNumToRender={20}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: 48 }}
          ListHeaderComponent={header}
          ListEmptyComponent={<Empty text="Nothing matches." />}
          renderItem={({ item: x }) => (
            <Row
              title={`${inList(x) ? '✓ ' : ''}${x.title}`}
              bold={inList(x)}
              cells={[
                { text: x.year && x.kind === 'movie' ? String(x.year) : '', width: YEAR },
                { text: x.rating === undefined ? '' : starText(x.rating), width: RATING },
                { text: x.watched ? shortDate(x.watched) : '', width: DATE },
              ]}
              onPress={() => toggle(toItem({ ...x, list: 'watched', year: x.kind === 'movie' ? x.year : undefined }))}
            />
          )}
        />
      )}
    </>
  );
}
