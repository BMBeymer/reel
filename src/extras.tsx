import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import { fullTitle, shelfOf } from './format';
import { servicesIn } from './lists';
import { buildReview, reviewText, reviewYears } from './review';
import { Body, SheetHead, type SheetProps } from './sheets';
import { useLibrary } from './store';
import { Action, Choices, Label, T, Toggles } from './ui';

export function ReviewSheet({ back }: SheetProps) {
  const { entries } = useLibrary();
  const years = useMemo(() => reviewYears(entries), [entries]);
  const [picked, setPicked] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const year = picked ?? years[0];
  const review = useMemo(() => (year ? buildReview(entries, year) : undefined), [entries, year]);
  const share = () => Share.share({ message: reviewText(review!) }).catch(() => setProblem('Sharing is not available here.'));
  return (
    <>
      <SheetHead left="Done" onLeft={back} right={review && 'Share'} onRight={share} />
      <Body>
        <T accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28 }}>{year ? `${year} in review` : 'Year in review'}</T>
        {problem && <T dim>{problem}</T>}
        {!review && <T dim style={{ marginTop: 8 }}>Log something with a watch date and your year will be here.</T>}
        {years.length > 1 && <Choices options={years} value={year} onChange={setPicked} />}
        {review?.sections.map((s) => (
          <View key={s.title}>
            <Label>{s.title}</Label>
            {s.lines.map((l, i) => (
              <View key={i} accessible style={{ flexDirection: 'row', gap: 12, paddingVertical: 4 }}>
                <T style={{ flex: 1 }}>{l.text}</T>
                <T style={{ fontVariant: ['tabular-nums'] }}>{l.value}</T>
              </View>
            ))}
          </View>
        ))}
      </Body>
    </>
  );
}

const CHOICES = 'random.v1';
const KINDS = ['All', 'Movies', 'TV'] as const;
const BOLD = 'Particularly interested only';

/** A random title that can be streamed now. */
export function RandomSheet({ open, back }: SheetProps) {
  const { entries, today } = useLibrary();
  const [services, setServices] = useState<string[]>([]);
  const [kind, setKind] = useState<(typeof KINDS)[number]>('All');
  const [bold, setBold] = useState(false);
  const [pickedId, setPickedId] = useState<string>();

  useEffect(() => {
    AsyncStorage.getItem(CHOICES).then((raw) => raw && setServices(JSON.parse(raw))).catch(() => {});
  }, []);
  const choose = (v: string[]) => {
    setServices(v);
    AsyncStorage.setItem(CHOICES, JSON.stringify(v)).catch(() => {});
  };

  const available = useMemo(() => entries.filter((e) => e.list === 'watch' && shelfOf(e, today) === 'available'), [entries, today]);
  const options = useMemo(() => servicesIn(available), [available]);
  // A remembered service with nothing on it right now should not empty the draw.
  const wanted = services.filter((s) => options.includes(s));
  const pool = available.filter(
    (e) =>
      (!wanted.length || wanted.includes(e.service ?? '')) &&
      (kind === 'All' || (kind === 'TV') === (e.kind === 'tv')) &&
      (!bold || e.priority),
  );
  const picked = pool.find((e) => e.id === pickedId);
  const draw = () => {
    const others = pool.length > 1 ? pool.filter((e) => e.id !== pickedId) : pool;
    setPickedId(others[Math.floor(Math.random() * others.length)]?.id);
  };

  return (
    <>
      <SheetHead left="Done" onLeft={back} />
      <Body>
        <T accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28 }}>Pick for me</T>
        {!!options.length && (
          <>
            <Label>Streaming on, any of</Label>
            <Toggles options={options} value={services} onChange={choose} />
          </>
        )}
        <Choices options={KINDS} value={kind} onChange={setKind} />
        <Toggles options={[BOLD]} value={bold ? [BOLD] : []} onChange={(v) => setBold(!!v.length)} />
        <Action title={picked ? 'Pick another' : `Pick one of ${pool.length}`} disabled={!pool.length || (!!picked && pool.length === 1)} onPress={draw} />
        {picked && (
          <View style={{ marginTop: 32 }}>
            <T style={{ fontSize: 30, lineHeight: 38, fontWeight: '700' }}>{fullTitle(picked)}</T>
            <T>{[picked.year, picked.service].filter(Boolean).join('  ')}</T>
            {!!picked.note && <T dim style={{ marginTop: 8 }}>{picked.note}</T>}
            <View style={{ marginTop: 16 }}>
              <Action title="Open" onPress={() => open({ type: 'entry', entry: picked })} />
              {!!picked.tmdb && <Action title="Details" onPress={() => open({ type: 'title', title: { id: picked.tmdb!, kind: picked.kind, title: picked.title } })} />}
            </View>
          </View>
        )}
      </Body>
    </>
  );
}
