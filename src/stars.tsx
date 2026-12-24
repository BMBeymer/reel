import * as Haptics from 'expo-haptics';
import { useMemo, useRef } from 'react';
import { PanResponder, Platform, Text, View } from 'react-native';
import { starText } from './format';
import { Press, T } from './ui';

const SIZE = 44;
const EMPTY = '#4a4a4a';

/** Halves are half a star wide. The very left edge is zero. */
export const ratingAt = (x: number) => (x < 6 ? 0 : Math.min(5, Math.ceil(x / (SIZE / 2)) / 2));

const Star = ({ color }: { color: string }) => (
  <Text allowFontScaling={false} style={{ width: SIZE, height: SIZE, fontSize: 38, lineHeight: SIZE, textAlign: 'center', color }}>★</Text>
);

/** Five stars to tap, or to drag across. */
export function StarInput({ value, onChange }: { value: number | undefined; onChange: (v: number | undefined) => void }) {
  const live = useRef({ value, onChange });
  live.current = { value, onChange };
  const pan = useMemo(() => {
    let start = 0;
    const set = (x: number) => {
      const next = ratingAt(x);
      if (next === live.current.value) return;
      if (Platform.OS !== 'web') Haptics.selectionAsync();
      live.current.value = next;
      live.current.onChange(next);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        start = e.nativeEvent.locationX;
        set(start);
      },
      onPanResponderMove: (_, g) => set(start + g.dx),
    });
  }, []);
  const step = (by: number) => onChange(Math.max(0, Math.min(5, (value ?? 0) + by)));

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
      <View
        testID="stars"
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Rating"
        accessibilityValue={{ text: value === undefined ? 'Not rated' : `${value} of 5 stars` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 0.5 : -0.5)}
        style={{ width: SIZE * 5, height: SIZE + 8, justifyContent: 'center' }}
      >
        <View pointerEvents="none" style={{ flexDirection: 'row' }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={{ width: SIZE, height: SIZE }}>
              <Star color={EMPTY} />
              <View style={{ position: 'absolute', left: 0, top: 0, overflow: 'hidden', height: SIZE, width: SIZE * Math.max(0, Math.min(1, (value ?? 0) - i)) }}>
                <Star color="#fff" />
              </View>
            </View>
          ))}
        </View>
      </View>
      <T dim={value === undefined} style={{ minWidth: 40 }}>{value === undefined ? 'None' : starText(value)}</T>
      {value !== undefined && <Press label="Clear rating" onPress={() => onChange(undefined)}><T dim>Clear</T></Press>}
    </View>
  );
}
