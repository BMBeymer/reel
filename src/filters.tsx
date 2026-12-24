import { View } from 'react-native';
import { badBound, countFilters, NO_FILTER, NOT_RATED, type Filter } from './filter';
import { formatRating, RATINGS } from './format';
import { Action, Field, Label, Press, T, Toggles } from './ui';

export function FilterButton({ filter, shown, onPress }: { filter: Filter; shown: boolean; onPress: () => void }) {
  const n = countFilters(filter);
  return (
    <Press onPress={onPress} selected={shown}>
      <T dim={!shown && !n}>{n ? `Filter (${n})` : 'Filter'}</T>
    </Press>
  );
}

function Range({ name, from, to, onFrom, onTo }: {
  name: string;
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
}) {
  const field = { keyboardType: 'numbers-and-punctuation', style: { flex: 1 } } as const;
  return (
    <>
      <Label>{name}</Label>
      <View style={{ flexDirection: 'row', gap: 20 }}>
        <Field accessibilityLabel={`${name} from`} value={from} onChangeText={onFrom} placeholder="From" {...field} />
        <Field accessibilityLabel={`${name} to`} value={to} onChangeText={onTo} placeholder="To" {...field} />
      </View>
      {(badBound(from) || badBound(to)) && <T dim>Use a year, or a date like 12.22 or 12.22.25.</T>}
    </>
  );
}

export function FilterPanel({ filter: f, onChange, services, watched }: {
  filter: Filter;
  onChange: (f: Filter) => void;
  /** Streaming services to choose from. */
  services: string[];
  watched: boolean;
}) {
  const set = (change: Partial<Filter>) => onChange({ ...f, ...change });
  const extra = watched ? 'Rewatches only' : 'Particularly interested only';
  const extraOn = watched ? f.rewatch : f.interested;
  return (
    <View style={{ paddingBottom: 16 }}>
      {watched && (
        <>
          <Label>Rating, any of</Label>
          <Toggles options={[...RATINGS.map(formatRating), NOT_RATED]} value={f.ratings} onChange={(ratings) => set({ ratings })} />
          <Range name="Watch date" from={f.watchedFrom} to={f.watchedTo} onFrom={(watchedFrom) => set({ watchedFrom })} onTo={(watchedTo) => set({ watchedTo })} />
        </>
      )}
      <Range name="Release date" from={f.releaseFrom} to={f.releaseTo} onFrom={(releaseFrom) => set({ releaseFrom })} onTo={(releaseTo) => set({ releaseTo })} />
      {!!services.length && (
        <>
          <Label>Streaming on, any of</Label>
          <Toggles options={services} value={f.services} onChange={(v) => set({ services: v })} />
        </>
      )}
      <View style={{ marginTop: 12 }}>
        <Toggles options={[extra]} value={extraOn ? [extra] : []} onChange={(v) => set(watched ? { rewatch: !!v.length } : { interested: !!v.length })} />
      </View>
      <Action title="Clear filters" onPress={() => onChange(NO_FILTER)} disabled={!countFilters(f)} />
    </View>
  );
}
