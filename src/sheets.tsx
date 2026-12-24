import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { Results } from './browse';
import { RandomSheet, ReviewSheet } from './extras';
import { ItemSheet, PickSheet, ToListSheet } from './custom';
import {
  addDays, episodeCode, formatRating, fullTitle, parseShortDate, RATINGS, REWATCH, sameTitle, shortDate, todayISO,
} from './format';
import { toItem } from './notes';
import { useLibrary } from './store';
import { getDetails, getSeason, type Details, type Episode, type Title } from './tmdb';
import type { Entry, NewEntry, NewItem } from './types';
import { Action, Choices, Field, Label, Press, T } from './ui';

export type Sheet =
  | { type: 'entry'; entry: NewEntry | Entry }
  | { type: 'title'; title: Title }
  | { type: 'link'; entry: Entry }
  | { type: 'toList'; item: NewItem }
  | { type: 'review' }
  | { type: 'random' }
  | { type: 'pick'; list: string }
  | { type: 'item'; list: string; item: string };
export type Open = (sheet: Sheet) => void;

export type SheetProps = { open: Open; back: () => void; close: () => void };

export function SheetView({ sheet: s, ...props }: SheetProps & { sheet: Sheet }) {
  switch (s.type) {
    case 'entry': return <EntrySheet entry={s.entry} {...props} />;
    case 'title': return <TitleSheet title={s.title} {...props} />;
    case 'link': return <LinkSheet entry={s.entry} {...props} />;
    case 'toList': return <ToListSheet item={s.item} {...props} />;
    case 'review': return <ReviewSheet {...props} />;
    case 'random': return <RandomSheet {...props} />;
    case 'pick': return <PickSheet list={s.list} {...props} />;
    case 'item': return <ItemSheet list={s.list} item={s.item} {...props} />;
  }
}

/** A log of the same movie, or the same episode, from before this one. */
const seenBefore = (entries: Entry[], e: NewEntry | Entry) =>
  entries.some(
    (x) => x.list === 'watched' && !('id' in e && x.id === e.id) && sameTitle(x, e) && x.season === e.season && x.episode === e.episode,
  );

export function SheetHead({ left, onLeft, right, onRight, disabled }: {
  left: string;
  onLeft: () => void;
  right?: string;
  onRight?: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
      <Press onPress={onLeft}><T>{left}</T></Press>
      {right && onRight && <Press onPress={onRight} disabled={disabled}><T style={{ fontWeight: '600' }}>{right}</T></Press>}
    </View>
  );
}

export const Body = ({ children }: { children: ReactNode }) => (
  <ScrollView
    automaticallyAdjustKeyboardInsets
    keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48 }}
  >
    {children}
  </ScrollView>
);

export function confirmDelete(name: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`Delete ${name}?`)) onYes();
    return;
  }
  Alert.alert(`Delete ${name}?`, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onYes },
  ]);
}

const isSaved = (e: NewEntry | Entry): e is Entry => 'id' in e;
const number = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : undefined);

export function EntrySheet({ entry, open, back, close }: SheetProps & { entry: NewEntry | Entry }) {
  const { add, update, remove, entries, apiKey } = useLibrary();
  // Linking happens on another sheet, so read the saved copy for what it fills in.
  const saved = isSaved(entry) ? entries.find((e) => e.id === entry.id) : undefined;
  const [list, setList] = useState(entry.list);
  const [title, setTitle] = useState(entry.title);
  const [kind, setKind] = useState(entry.kind);
  const [season, setSeason] = useState(String(entry.season ?? ''));
  const [episode, setEpisode] = useState(String(entry.episode ?? ''));
  const [year, setYear] = useState(String(entry.year ?? ''));
  const [rating, setRating] = useState(entry.rating);
  const [date, setDate] = useState(entry.watched ? shortDate(entry.watched) : '');
  const [release, setRelease] = useState(entry.release ? shortDate(entry.release) : '');
  const [service, setService] = useState(entry.service ?? '');
  const [note, setNote] = useState(entry.note ?? '');
  const [priority, setPriority] = useState(!!entry.priority);
  // A new log of something seen before starts out as a rewatch.
  const [rewatch, setRewatch] = useState(entry.rewatch ?? (!saved && entry.list === 'watched' && !!entry.title && seenBefore(entries, entry)));

  useEffect(() => {
    if (!saved?.tmdb) return;
    setService(saved.service ?? '');
    setRelease(saved.release ? shortDate(saved.release) : '');
  }, [saved?.tmdb, saved?.service, saved?.release]);

  const watched = list === 'watched';
  const iso = parseShortDate(date);
  const releaseISO = parseShortDate(release);
  const yearOk = !year.trim() || /^\d{4}$/.test(year.trim());
  const tvOk = kind === 'movie' || (!season.trim() && !episode.trim()) || (!!number(season) && !!number(episode));
  const wrong = !title.trim()
    ? 'Add a name.'
    : !tvOk
      ? 'Season and episode need to be numbers.'
      : !yearOk
        ? 'The year needs four digits.'
        : watched && !iso
          ? 'The watch date should look like 12.22.'
          : release.trim() && !releaseISO
            ? 'The release date should look like 12.22.'
            : undefined;

  const build = (): NewEntry => {
    const { id: _id, seq: _seq, ...base } = { ...entry, ...saved } as Entry;
    return {
      ...base,
      list,
      kind,
      title: title.trim(),
      season: kind === 'tv' ? number(season) : undefined,
      episode: kind === 'tv' ? number(episode) : undefined,
      year: number(year),
      rating: watched ? rating : undefined,
      watched: watched ? iso : undefined,
      release: releaseISO,
      service: service.trim() || undefined,
      priority: priority || undefined,
      note: note.trim() || undefined,
      rewatch: rewatch || undefined,
      pos: list === base.list ? base.pos : undefined,
    };
  };

  const save = () => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (saved && saved.list === 'watch' && watched) {
      // Goes to the end of the watched list, as if it had just been written down.
      remove(saved.id);
      add([build()]);
    } else if (saved) update(saved.id, build());
    else add([build()]);
    close();
  };

  const next = () => {
    const s = number(season)!;
    const e = number(episode)! + 1;
    const { rating: _r, id: _i, seq: _s, pos: _p, rewatch: _w, note: _n, ...rest } = { ...entry, ...saved } as Entry;
    const already = entries.some(
      (x) => x.list === 'watched' && x.title === rest.title && x.season === s && x.episode === e,
    );
    open({
      type: 'entry',
      entry: { ...rest, list: 'watched', episode: e, watched: todayISO(), release: undefined, rating: already ? undefined : saved?.rating },
    });
  };

  const markWatched = () => {
    if (seenBefore(entries, build())) setRewatch(true);
    setList('watched');
    setDate(shortDate(todayISO()));
  };

  return (
    <>
      <SheetHead left="Cancel" onLeft={back} right="Save" onRight={save} disabled={!!wrong} />
      <Body>
        <Field value={title} onChangeText={setTitle} placeholder="Name" style={{ fontSize: 22, lineHeight: 28 }} />
        {wrong && <T dim style={{ marginTop: 8 }}>{wrong}</T>}

        {saved?.list === 'watch' && !watched && <Action title="Watched it" onPress={markWatched} />}
        {saved?.list === 'watched' && kind === 'tv' && !!number(episode) && (
          <Action title={`Log next episode ${number(season)}.${number(episode)! + 1}`} onPress={next} />
        )}

        {!watched && (
          <>
            <Label>Particularly interested</Label>
            <Choices options={['Yes', 'No']} value={priority ? 'Yes' : 'No'} onChange={(v) => setPriority(v === 'Yes')} />
          </>
        )}

        {watched && (
          <>
            <Label>Rating</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {RATINGS.map((r) => (
                <Press
                  key={r}
                  label={`${r} stars`}
                  selected={rating === r}
                  onPress={() => {
                    if (Platform.OS !== 'web') Haptics.selectionAsync();
                    setRating(rating === r ? undefined : r);
                  }}
                  style={{ width: '16.6%', minHeight: 44 }}
                >
                  <T dim={rating !== r} style={rating === r && { fontWeight: '700' }}>{formatRating(r)}</T>
                </Press>
              ))}
            </View>

            <Label>Watched</Label>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
              <Field accessibilityLabel="Watch date" value={date} onChangeText={setDate} placeholder="12.22" keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
              <Press label="Day before" disabled={!iso} onPress={() => setDate(shortDate(addDays(iso!, -1)))}><T>−1</T></Press>
              <Press label="Day after" disabled={!iso} onPress={() => setDate(shortDate(addDays(iso!, 1)))}><T>+1</T></Press>
              <Press onPress={() => setDate(shortDate(todayISO()))}><T>Today</T></Press>
            </View>
          </>
        )}

        <Label>Note</Label>
        <Field accessibilityLabel="Note" value={note} onChangeText={setNote} placeholder="Why, or who recommended it" multiline autoCorrect autoCapitalize="sentences" />

        <Label>{`Rewatch ${REWATCH}`}</Label>
        <Choices options={['Yes', 'No']} value={rewatch ? 'Yes' : 'No'} onChange={(v) => setRewatch(v === 'Yes')} />

        <Label>Type</Label>
        <Choices options={['Movie', 'TV']} value={kind === 'tv' ? 'TV' : 'Movie'} onChange={(v) => setKind(v === 'TV' ? 'tv' : 'movie')} />
        {kind === 'tv' && (
          <View style={{ flexDirection: 'row', gap: 20 }}>
            <Field accessibilityLabel="Season" value={season} onChangeText={setSeason} placeholder="Season" keyboardType="number-pad" style={{ flex: 1 }} />
            <Field accessibilityLabel="Episode" value={episode} onChangeText={setEpisode} placeholder="Episode" keyboardType="number-pad" style={{ flex: 1 }} />
          </View>
        )}

        <Label>Year</Label>
        <Field accessibilityLabel="Year" value={year} onChangeText={setYear} placeholder="2026" keyboardType="number-pad" />
        <Label>Release date, if it is not out yet</Label>
        <Field accessibilityLabel="Release date" value={release} onChangeText={setRelease} placeholder="12.25" keyboardType="numbers-and-punctuation" />
        <Label>Streaming on</Label>
        <Field accessibilityLabel="Streaming on" value={service} onChangeText={setService} placeholder="Netflix" />

        {saved && (
          <View style={{ marginTop: 28 }}>
            <Action title="Add to a list" onPress={() => open({ type: 'toList', item: toItem({ ...saved, rewatch: saved.kind === 'movie' ? rewatch : undefined, year: saved.kind === 'movie' ? saved.year : undefined }) })} />
            {!!saved.tmdb && <Action title="Details" onPress={() => open({ type: 'title', title: { id: saved.tmdb!, kind: saved.kind, title: saved.title } })} />}
            {!!apiKey && <Action title={saved.tmdb ? 'Change TMDB match' : 'Match to TMDB'} onPress={() => open({ type: 'link', entry: saved })} />}
            <Action title="Delete" onPress={() => confirmDelete(fullTitle(saved), () => { remove(saved.id); close(); })} />
          </View>
        )}
      </Body>
    </>
  );
}

export function TitleSheet({ title, open, back }: SheetProps & { title: Title }) {
  const { apiKey, entries, add, update } = useLibrary();
  const [info, setInfo] = useState<Details>();
  const [problem, setProblem] = useState<string>();
  const [season, setSeason] = useState<number>();
  const [episodes, setEpisodes] = useState<Episode[]>([]);

  useEffect(() => {
    getDetails(apiKey, title.kind, title.id).then(setInfo, (e) => setProblem(e.message));
  }, [apiKey, title.kind, title.id]);
  useEffect(() => {
    if (season === undefined) return;
    let live = true;
    setEpisodes([]);
    getSeason(apiKey, title.id, season).then((x) => live && setEpisodes(x), (e) => live && setProblem(e.message));
    return () => {
      live = false;
    };
  }, [apiKey, title.id, season]);

  const mine = entries.filter((e) => e.tmdb === title.id && e.kind === title.kind);
  const want = mine.find((e) => e.list === 'watch');
  const wanted = !!want;
  const logs = mine.filter((e) => e.list === 'watched');
  // Keep using the name already in the list, such as "Abbott" for Abbott Elementary.
  const name = mine[0]?.title ?? info?.title ?? title.title;
  const yearOf = (iso?: string) => (iso ? Number(iso.slice(0, 4)) : undefined);

  const base = (list: 'watched' | 'watch'): NewEntry => ({
    list,
    kind: title.kind,
    title: name,
    year: yearOf(info?.release),
    release: info?.release,
    service: info?.service,
    tmdb: title.id,
    ...(list === 'watched' ? { watched: todayISO() } : { checked: Date.now() }),
  });
  const log = (ep?: { season: number; episode: Episode }) => {
    const waiting = mine.find((e) => e.list === 'watch' && (title.kind === 'movie' || !ep || e.season === undefined || (e.season === ep.season && e.episode === ep.episode.number)));
    const draft = base('watched');
    if (ep) Object.assign(draft, { season: ep.season, episode: ep.episode.number, release: ep.episode.release, year: yearOf(ep.episode.release) ?? draft.year });
    // Logging something from the to watch list moves it, instead of leaving a copy behind.
    open({ type: 'entry', entry: waiting ? { ...waiting, ...draft, title: waiting.title } : draft });
  };

  return (
    <>
      <SheetHead left="Back" onLeft={back} />
      <Body>
        <T style={{ fontSize: 22, lineHeight: 28 }}>{info?.title ?? title.title}</T>
        {problem && <T dim style={{ marginTop: 8 }}>{problem}</T>}
        {info && (
          <>
            <T dim style={{ marginTop: 4 }}>
              {[
                info.release && (info.release > todayISO() ? `Out ${shortDate(info.release)}` : info.release.slice(0, 4)),
                info.runtime && `${info.runtime} min`,
                info.genres.slice(0, 2).join(', '),
              ].filter(Boolean).join('  ')}
            </T>
            <T style={{ marginTop: 4 }}>{info.service ? `Streaming on ${info.service}` : 'Not streaming'}</T>
            <View style={{ marginTop: 16 }}>
              <Action title={wanted ? 'On your to watch list' : 'Want to watch'} disabled={wanted} onPress={() => add([base('watch')])} />
              {want && (
                <Action
                  title={want.priority ? 'Particularly interested: yes' : 'Mark as particularly interested'}
                  onPress={() => { const { id, seq: _s, ...rest } = want; update(id, { ...rest, priority: !want.priority || undefined }); }}
                />
              )}
              {title.kind === 'movie' && <Action title={logs.length ? 'Watched it again' : 'Watched it'} onPress={() => log()} />}
              <Action title="Add to a list" onPress={() => open({ type: 'toList', item: { kind: title.kind, title: name, tmdb: title.id, ...(title.kind === 'movie' ? { year: yearOf(info.release) } : {}) } })} />
            </View>
            {!!info.overview && <T style={{ marginTop: 20 }}>{info.overview}</T>}
            {!!info.cast.length && <><Label>Cast</Label><T>{info.cast.join(', ')}</T></>}
            {title.kind === 'movie' && !!logs.length && (
              <>
                <Label>You watched it</Label>
                {logs.map((e) => <T key={e.id}>{[e.watched && shortDate(e.watched), e.rating !== undefined && formatRating(e.rating)].filter(Boolean).join('  ')}</T>)}
              </>
            )}
            {!!info.seasons.length && (
              <>
                <Label>Season</Label>
                <Choices options={info.seasons.map((s) => String(s.number))} value={season === undefined ? undefined : String(season)} onChange={(v) => setSeason(Number(v))} />
                {episodes.map((ep) => {
                  const done = logs.find((e) => e.season === season && e.episode === ep.number);
                  const soon = ep.release && ep.release > todayISO();
                  return (
                    <Press key={ep.number} onPress={() => log({ season: season!, episode: ep })} label={`Log ${episodeCode({ season, episode: ep.number })} ${ep.name}`}>
                      <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 8 }}>
                        <T style={{ flex: 1 }}>{`${season}.${ep.number}  ${ep.name}`}</T>
                        <T>{done ? (done.rating !== undefined ? formatRating(done.rating) : 'Seen') : soon ? shortDate(ep.release!) : ''}</T>
                      </View>
                    </Press>
                  );
                })}
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}

export function LinkSheet({ entry, back }: SheetProps & { entry: Entry }) {
  const { link } = useLibrary();
  const [find, setFind] = useState(entry.title);
  const [problem, setProblem] = useState<string>();
  return (
    <>
      <SheetHead left="Back" onLeft={back} />
      <Results
        query={find}
        kind={entry.kind}
        onPick={(t) => link(entry, t.id).then(back, (e) => setProblem(e.message))}
        header={
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            <Field value={find} onChangeText={setFind} placeholder="Search" />
            <T dim style={{ marginTop: 8 }}>
              {problem ?? `Pick the right one. Your name for it stays "${entry.title}"${entry.kind === 'tv' ? ', and every episode is matched too' : ''}.`}
            </T>
          </View>
        }
      />
    </>
  );
}
