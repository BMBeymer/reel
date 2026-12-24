import { useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import { drawNext } from './filter';
import { fullTitle, servicesOf } from './format';
import { fitsTime, pickable } from './insights';
import { buildReview, reviewText, reviewYears } from './review';
import { Body, SheetHead, type SheetProps } from './sheets';
import { useLibrary } from './store';
import { Action, Choices, GOLD, Label, T, Toggles } from './ui';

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

const KINDS = ['All', 'Movies', 'TV'] as const;
const TIMES = ['Any length', 'Under 30 min', 'Under 60 min', 'Under 100 min', 'Under 120 min'] as const;
const BOLD = 'Particularly interested only';

/** A random title that can be streamed now, on a service the person has. */
export function RandomSheet({ open, back }: SheetProps) {
  const { entries, today, profile } = useLibrary();
  const [kind, setKind] = useState<(typeof KINDS)[number]>('All');
  const [only, setOnly] = useState(false);
  const [time, setTime] = useState<(typeof TIMES)[number]>('Any length');
  const [picked, setPicked] = useState<string>();
  const [shown, setShown] = useState<string[]>([]);
  const mine = profile.services;

  const limit = Number(/\d+/.exec(time)?.[0]) || undefined;
  const able = pickable(entries, mine, today).filter(
    (e) =>
      (kind === 'All' || (kind === 'TV') === (e.kind === 'tv')) &&
      (!only || e.priority),
  );
  const pool = able.filter((e) => fitsTime(e, limit));
  const unknown = limit ? able.filter((e) => !e.minutes).length : 0;
  const pick = pool.find((e) => e.id === picked);
  const draw = () => {
    const next = drawNext(pool, shown, picked, Math.random);
    if (!next) return;
    setPicked(next.pick.id);
    setShown(next.shown);
  };
  const where = pick && servicesOf(pick).filter((s) => !mine.length || mine.includes(s)).join(', ');

  return (
    <>
      <SheetHead left="Done" onLeft={back} />
      <Body>
        <T accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28 }}>Pick for me</T>
        <T dim style={{ marginTop: 4 }}>
          {mine.length ? `From ${mine.join(', ')}.` : 'From every service. Choose the ones you have in your profile to narrow it down.'} Titles you are particularly interested in come up first.
        </T>
        <Action title={mine.length ? 'Change your services' : 'Choose your services'} onPress={() => open({ type: 'profile' })} />
        <Choices options={KINDS} value={kind} onChange={setKind} />
        <Toggles options={[BOLD]} value={only ? [BOLD] : []} onChange={(v) => setOnly(!!v.length)} />
        <Choices options={TIMES} value={time} onChange={setTime} />
        {!!limit && kind !== 'Movies' && <T dim>For TV, this is the length of one episode.</T>}
        {!!unknown && <T dim>{`${unknown} left out because the length is not known. Titles need to be matched to TMDB for that.`}</T>}
        {!pool.length && <T dim>Nothing on your to watch list fits.</T>}
        <Action title={pick ? 'Pick another' : `Pick one of ${pool.length}`} disabled={!pool.length || (!!pick && pool.length === 1)} onPress={draw} />
        {pick && (
          <View style={{ marginTop: 32 }}>
            <T style={[{ fontSize: 30, lineHeight: 38, fontWeight: '700' }, pick.priority && { color: GOLD }]}>{fullTitle(pick)}</T>
            <T>{[pick.year, where, pick.minutes && `${pick.minutes} min`].filter(Boolean).join('  ')}</T>
            {!!pick.note && <T dim style={{ marginTop: 8 }}>{pick.note}</T>}
            <View style={{ marginTop: 16 }}>
              <Action title="Open" onPress={() => open({ type: 'entry', entry: pick })} />
              {!!pick.tmdb && <Action title="Details" onPress={() => open({ type: 'title', title: { id: pick.tmdb!, kind: pick.kind, title: pick.title } })} />}
            </View>
          </View>
        )}
      </Body>
    </>
  );
}
