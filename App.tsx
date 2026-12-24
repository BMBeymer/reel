import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Modal, Platform, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Browse } from './src/browse';
import { todayISO } from './src/format';
import { Lists } from './src/custom';
import { Arrange, type ArrangeJob } from './src/arrange';
import { Watched } from './src/lists';
import { ToWatchTab } from './src/next';
import { More } from './src/more';
import { SheetView, type Sheet } from './src/sheets';
import { LibraryProvider, useLibrary } from './src/store';
import { LINE, Press, T } from './src/ui';

const TABS = { Watched, 'To watch': ToWatchTab, Lists, Browse, More };
type Tab = keyof typeof TABS;

function Main() {
  const { ready, problem } = useLibrary();
  const [tab, setTab] = useState<Tab>('Watched');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const open = (s: Sheet) => setSheets((all) => [...all, s]);
  const props = { open, back: () => setSheets((all) => all.slice(0, -1)), close: () => setSheets([]) };
  // Tabs that have been opened stay as they were left.
  const [visited, setVisited] = useState<Tab[]>(['Watched']);
  const [job, setJob] = useState<ArrangeJob>();

  if (!ready) return null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, minHeight: 48 }}>
        <T accessibilityRole="header" style={{ fontSize: 26, lineHeight: 34, fontWeight: '600' }}>{tab}</T>
        {(tab === 'Watched' || tab === 'To watch') && (
          <View style={{ flexDirection: 'row', gap: 20 }}>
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
          </View>
        )}
      </View>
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
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: LINE }}>
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Press
            key={t}
            selected={t === tab}
            style={{ flex: 1, alignItems: 'center', minHeight: 48 }}
            onPress={() => {
              if (Platform.OS !== 'web') Haptics.selectionAsync();
              setTab(t);
              setVisited((all) => (all.includes(t) ? all : [...all, t]));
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
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider style={{ backgroundColor: '#000' }}>
      <StatusBar style="light" />
      <LibraryProvider>
        <Main />
      </LibraryProvider>
    </SafeAreaProvider>
  );
}
