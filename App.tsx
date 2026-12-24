import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Linking, Modal, Platform, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Browse } from './src/browse';
import { todayISO } from './src/format';
import { Lists } from './src/custom';
import { Arrange, type ArrangeJob } from './src/arrange';
import { FollowingProvider, useFollowing } from './src/following';
import { readLink } from './src/insights';
import { Watched } from './src/lists';
import { ToWatchTab } from './src/next';
import type { Saved } from './src/backup';
import { More } from './src/more';
import { Avatar, backupText } from './src/profile';
import { SheetView, type Sheet } from './src/sheets';
import { LibraryProvider, useLibrary } from './src/store';
import { Action, LINE, Press, T } from './src/ui';

const TABS = { Watched, 'To watch': ToWatchTab, Lists, Browse, More };
type Tab = keyof typeof TABS;

function Main() {
  const { ready, problem, entries, listCloud, restore, tick } = useLibrary();
  const edge = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('Watched');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const open = (s: Sheet) => setSheets((all) => [...all, s]);
  const props = { open, back: () => setSheets((all) => all.slice(0, -1)), close: () => setSheets([]) };
  // Tabs that have been opened stay as they were left.
  const [visited, setVisited] = useState<Tab[]>(['Watched']);
  const [job, setJob] = useState<ArrangeJob>();

  const show = (t: Tab) => {
    setTab(t);
    setVisited((all) => (all.includes(t) ? all : [...all, t]));
  };

  // A tap on a widget opens the app with a link.
  const { setView } = useFollowing();
  const [link, setLink] = useState<string>();
  useEffect(() => {
    Linking.getInitialURL().then((url) => url && setLink(url), () => {});
    const sub = Linking.addEventListener('url', ({ url }) => setLink(url));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!ready || !link) return;
    setLink(undefined);
    const to = readLink(link);
    if (!to) return;
    show('To watch');
    setView(to.to === 'next' ? 'Next episodes' : 'Titles');
    const entry = to.to === 'pick' && entries.find((e) => e.id === to.id);
    // Something half typed is not thrown away.
    setSheets((all) => (all.some((s) => s.type === 'entry') ? all : entry ? [{ type: 'entry', entry }] : []));
  }, [ready, link, entries, setView]);

  // On a new phone iCloud can take a moment to bring the backups down.
  const [offer, setOffer] = useState<Saved>();
  const empty = ready && !entries.length;
  useEffect(() => {
    if (!empty) return;
    const look = () => setOffer(listCloud().find((b) => b.entries > 0));
    look();
    const timers = [2, 6, 15, 30].map((s) => setTimeout(look, s * 1000));
    return () => timers.forEach(clearTimeout);
  }, [empty, listCloud, tick]);

  if (!ready) return null;
  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: edge.top, paddingLeft: edge.left, paddingRight: edge.right }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, minHeight: 56 }}>
        <T accessibilityRole="header" style={{ fontSize: 26, lineHeight: 34, fontWeight: '600' }}>{tab}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          {(tab === 'Watched' || tab === 'To watch') && (
          <>
            <Press onPress={() => open({ type: tab === 'Watched' ? 'review' : 'random' })}>
              <T>{tab === 'Watched' ? 'Year in review' : 'Pick for me'}</T>
            </Press>
            <Press
              label={tab === 'Watched' ? 'Log something by hand' : 'Add something by hand'}
              onPress={() =>
                open({
                  type: 'entry',
                  entry: tab === 'Watched'
                    ? { list: 'watched', kind: 'movie', title: '', watched: todayISO() }
                    : { list: 'watch', kind: 'movie', title: '' },
                })
              }
            >
              <T>Add</T>
            </Press>
          </>
          )}
          <Press label="Your profile" onPress={() => open({ type: 'profile' })}><Avatar /></Press>
        </View>
      </View>
      {offer && !entries.length && (
        <View style={{ paddingHorizontal: 16 }}>
          <T>{`There is a backup in iCloud: ${backupText(offer)}.`}</T>
          <Action title="Restore it" onPress={() => restore(offer.key).catch(() => setOffer(undefined))} />
        </View>
      )}
      {problem && <T style={{ padding: 16 }}>{problem}</T>}
      <View style={{ flex: 1 }}>
        {visited.map((t) => {
          const Screen = TABS[t];
          return (
            <View key={t} style={{ flex: 1, display: t === tab ? 'flex' : 'none' }}>
              <Screen open={open} arrange={setJob} />
            </View>
          );
        })}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: LINE, paddingTop: 4, paddingBottom: edge.bottom + 10 }}>
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Press
            key={t}
            selected={t === tab}
            style={{ flex: 1, alignItems: 'center', minHeight: 48 }}
            onPress={() => {
              if (Platform.OS !== 'web') Haptics.selectionAsync();
              show(t);
            }}
          >
            <T dim={t !== tab} maxFontSizeMultiplier={1.15} style={{ fontSize: 15 }}>{t}</T>
          </Press>
        ))}
      </View>

      {job && <Arrange job={job} onClose={() => setJob(undefined)} />}

      <Modal visible={sheets.length > 0} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.close}>
        <View style={{ flex: 1, backgroundColor: '#000', paddingTop: 8 }}>
          {sheets.map((s, i) => (
            // Sheets underneath stay mounted so unsaved typing is still there on the way back.
            <View key={i} style={{ flex: 1, display: i === sheets.length - 1 ? 'flex' : 'none' }}>
              <SheetView sheet={s} {...props} />
            </View>
          ))}
        </View>
      </Modal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider style={{ backgroundColor: '#000' }}>
      <StatusBar style="light" />
      <LibraryProvider>
        <FollowingProvider>
          <Main />
        </FollowingProvider>
      </LibraryProvider>
    </SafeAreaProvider>
  );
}
