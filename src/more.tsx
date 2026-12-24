import { useEffect, useMemo, useState } from 'react';
import { alertsOn, SUPPORTED, turnOff, turnOn } from './alerts';
import { Linking, ScrollView, Share, View } from 'react-native';
import { onlyNew, parseNotes, writeNotes } from './notes';
import type { TabProps } from './lists';
import { groupOf, REWATCH } from './format';
import { useLibrary } from './store';
import { checkKey } from './tmdb';
import type { Entry } from './types';
import { Action, Field, Label, Press, T } from './ui';

export function More({ open }: TabProps) {
  const { entries, lists, markRewatches, apiKey, setApiKey, importNew, matchAll, progress } = useLibrary();
  const [key, setKey] = useState('');
  const [keyNote, setKeyNote] = useState<string>();
  const [text, setText] = useState('');
  const [importNote, setImportNote] = useState<string>();
  const [matchNote, setMatchNote] = useState<string>();
  const [exportNote, setExportNote] = useState<string>();

  const preview = useMemo(() => {
    if (!text.trim()) return undefined;
    const { entries: found, lists: foundLists, skipped } = parseNotes(text);
    return { found, foundLists, skipped, fresh: onlyNew(entries, found).length };
  }, [text, entries]);

  // Matched by an earlier version, which kept the name from the notes.
  const untitled = useMemo(() => new Set(entries.filter((e) => e.tmdb && !e.titled).map((e) => `${e.kind}#${e.tmdb}`)).size, [entries]);
  const unmatched = useMemo(() => {
    const groups = new Map<string, { entry: Entry; count: number }>();
    for (const e of entries) {
      if (e.tmdb) continue;
      const g = groups.get(groupOf(e));
      if (g) g.count++;
      else groups.set(groupOf(e), { entry: e, count: 1 });
    }
    return [...groups.values()].sort((a, b) => b.count - a.count);
  }, [entries]);

  // In the notes, something without a rating was usually a rewatch.
  const unrated = useMemo(() => entries.filter((e) => e.list === 'watched' && e.rating === undefined && !e.rewatch), [entries]);
  const [marked, setMarked] = useState<string>();

  const [alerts, setAlerts] = useState(false);
  const [alertNote, setAlertNote] = useState<string>();
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    alertsOn().then(setAlerts, () => {});
  }, []);
  const toggleAlerts = async () => {
    try {
      setAlertNote(undefined);
      if (alerts) await turnOff();
      else if (!(await turnOn(entries))) {
        setDenied(true);
        setAlertNote('Alerts are turned off for this app in your phone settings.');
        return;
      }
      setDenied(false);
      setAlerts(!alerts);
    } catch {
      setAlertNote('That did not work. Try again.');
    }
  };

  const saveKey = async () => {
    setKeyNote('Checking');
    try {
      await checkKey(key.trim());
      await setApiKey(key.trim());
      setKey('');
      setKeyNote(undefined);
    } catch (e) {
      setKeyNote((e as Error).message);
    }
  };

  const doExport = async () => {
    try {
      await Share.share({ message: writeNotes(entries, lists) });
      setExportNote(undefined);
    } catch {
      setExportNote('Sharing is not available here.');
    }
  };

  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 64 }}>
      <Label>Import from Notes</Label>
      <T>Copy your whole note and paste it here. Lines that are not movies or shows are left out.</T>
      <Field value={text} onChangeText={(t) => { setText(t); setImportNote(undefined); }} placeholder="Paste here" multiline scrollEnabled style={{ maxHeight: 140 }} />
      {preview && (
        <>
          <T style={{ marginTop: 8 }}>
            {`${preview.fresh} to add` +
              (preview.found.length > preview.fresh ? `, ${preview.found.length - preview.fresh} already saved` : '') +
              (preview.foundLists.length ? `, ${preview.foundLists.length} custom lists` : '') +
              (preview.skipped.length ? `, ${preview.skipped.length} lines left out` : '')}
          </T>
          {preview.skipped.slice(0, 8).map((s, i) => <T dim key={i} numberOfLines={1}>{s}</T>)}
          {preview.skipped.length > 8 && <T dim>{`and ${preview.skipped.length - 8} more`}</T>}
          <Action
            title={preview.foundLists.length ? 'Add these' : `Add ${preview.fresh}`}
            disabled={!preview.fresh && !preview.foundLists.length}
            onPress={() => { const n = importNew(preview.found, preview.foundLists); setText(''); setImportNote(`Added ${n}.`); }}
          />
        </>
      )}
      {importNote && <T style={{ marginTop: 8 }}>{importNote}</T>}

      <Label>Export</Label>
      <T>iCloud backup is in your profile. This makes a copy you can read and keep anywhere.</T>
      <Action title="Export as text" onPress={doExport} disabled={!entries.length} />
      {exportNote && <T dim>{exportNote}</T>}

      {(!!unrated.length || marked) && (
        <>
          <Label>{`Rewatches ${REWATCH}`}</Label>
          {marked ? <T>{marked}</T> : (
            <>
              <T>{`${unrated.length} watched titles have no rating. If those were rewatches, you can mark them all at once. You can still change each one.`}</T>
              <Action
                title={`Mark ${unrated.length} as rewatches`}
                onPress={() => { setMarked(`Marked ${unrated.length}.`); markRewatches(unrated.map((e) => e.id)); }}
              />
            </>
          )}
        </>
      )}

      <Label>Release alerts</Label>
      <T>Get an alert for yellow titles on the day they come out, and when they start streaming. The streaming check runs when you open the app, and now and then when it is closed.</T>
      {SUPPORTED ? (
        <Action title={alerts ? 'Turn off alerts' : 'Turn on alerts'} onPress={toggleAlerts} />
      ) : (
        <T dim>Alerts work only on iPhone.</T>
      )}
      {alertNote && <T dim>{alertNote}</T>}
      {denied && <Action title="Open phone settings" onPress={() => Linking.openSettings()} />}

      <Label>TMDB key</Label>
      {apiKey ? (
        <>
          <T>Connected. Search, release dates and streaming services are on.</T>
          <Action title="Remove key" onPress={() => setApiKey('')} />
        </>
      ) : (
        <>
          <T>Needed for browsing, release dates and streaming services. It is free from themoviedb.org, under Settings, API.</T>
          <Field value={key} onChangeText={setKey} placeholder="API key or read access token" autoCapitalize="none" secureTextEntry />
          <Action title="Save key" onPress={saveKey} disabled={!key.trim()} />
          {keyNote && <T dim>{keyNote}</T>}
        </>
      )}

      {!!apiKey && (!!unmatched.length || !!untitled) && (
        <>
          <Label>{`Not matched to TMDB  ${unmatched.length}`}</Label>
          <T>Matching fills in where things stream and changes each name to the one TMDB uses. Exact names are found for you. Shortened ones, like HOTD, need a tap. You can still search for the short name.</T>
          <Action
            title={progress ? `Matching ${progress.done} of ${progress.total}` : 'Match automatically'}
            disabled={!!progress}
            onPress={() => {
              setMatchNote(undefined);
              matchAll().then(
                (r) => setMatchNote(`Matched ${r.matched}${r.renamed ? ` and renamed ${r.renamed}` : ''}. ${r.left} left to do by hand.`),
                (e) => setMatchNote(e.message),
              );
            }}
          />
          {!progress && !!untitled && <T dim>{`${untitled} matched before still have the name from your notes. Matching updates them too.`}</T>}
          {matchNote && <T style={{ marginVertical: 8 }}>{matchNote}</T>}
          {!progress && unmatched.slice(0, 100).map(({ entry, count }) => (
            <Press key={entry.id} onPress={() => open({ type: 'link', entry })}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <T style={{ flex: 1 }}>{entry.title}</T>
                {count > 1 && <T>{count}</T>}
              </View>
            </Press>
          ))}
        </>
      )}

      <Label>About</Label>
      <T dim>This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability is from JustWatch.</T>
      <Action title="themoviedb.org" onPress={() => Linking.openURL('https://www.themoviedb.org')} />
    </ScrollView>
  );
}
