import * as Haptics from 'expo-haptics';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, PanResponder, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { move } from './filter';
import { SheetHead } from './sheets';
import { GOLD, LINE, Press, T } from './ui';

export type ArrangeItem = { id: string; label: string; note?: string; gold?: boolean };
export type ArrangeJob = {
  title: string;
  items: ArrangeItem[];
  ranked?: boolean;
  onSave: (ids: string[]) => void;
};

const ROW = 46;
const EDGE = 70;

const Line = memo(function Line({ item, number, chosen, hidden, shift, onPress }: {
  item: ArrangeItem;
  number?: number;
  chosen: boolean;
  hidden: boolean;
  shift: number;
  onPress: (id: string) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      accessibilityHint="Select, then use the buttons at the bottom to move it"
      onPress={() => onPress(item.id)}
      style={{
        height: ROW, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 64,
        opacity: hidden ? 0 : 1, transform: [{ translateY: shift }], backgroundColor: chosen ? LINE : '#000',
      }}
    >
      {number !== undefined && <T dim style={{ minWidth: 24 }}>{number}</T>}
      <T numberOfLines={1} style={[{ flex: 1 }, item.gold && { color: GOLD, fontWeight: '700' }]}>{item.label}</T>
      <T style={item.gold && { color: GOLD }}>{item.note}</T>
      <Grip />
    </Pressable>
  );
});

const Grip = () => (
  <View pointerEvents="none" style={{ position: 'absolute', right: 20, top: 16, gap: 5 }}>
    {[0, 1, 2].map((i) => <View key={i} style={{ width: 20, height: 2, backgroundColor: '#fff' }} />)}
  </View>
);

/** Drag by the handle, or tap a title and use the buttons. Nothing changes until Save. */
export function Arrange({ job, onClose }: { job: ArrangeJob; onClose: () => void }) {
  const edge = useSafeAreaInsets();
  const [rows, setRows] = useState(job.items);
  const [drag, setDrag] = useState<{ from: number; to: number }>();
  const [chosen, setChosen] = useState<string>();
  const [changed, setChanged] = useState(false);
  const list = useRef<FlatList<ArrangeItem>>(null);
  const top = useRef(new Animated.Value(0)).current;
  const live = useRef({ rows, offset: 0, height: 0, finger: 0, from: -1, to: -1, grab: 0 });
  live.current.rows = rows;
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);

  const responder = useMemo(() => {
    const at = live.current;
    const place = () => {
      const y = Math.max(0, Math.min(at.height, at.finger));
      top.setValue(y - at.grab);
      const to = Math.max(0, Math.min(at.rows.length - 1, Math.floor((y + at.offset) / ROW)));
      if (to !== at.to) {
        at.to = to;
        if (Platform.OS !== 'web') Haptics.selectionAsync();
        setDrag({ from: at.from, to });
      }
    };
    const end = (keep: boolean) => {
      clearInterval(timer.current);
      const { from, to } = at;
      at.from = -1;
      setDrag(undefined);
      if (keep && from >= 0 && from !== to) {
        setRows((r) => move(r, from, to));
        setChanged(true);
      }
    };
    let start = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        start = e.nativeEvent.locationY;
        const from = Math.floor((start + at.offset) / ROW);
        if (from < 0 || from >= at.rows.length) return;
        Object.assign(at, { from, to: from, finger: start, grab: start + at.offset - from * ROW });
        top.setValue(start - at.grab);
        setChosen(undefined);
        setDrag({ from, to: from });
        // Holding a title near the top or bottom scrolls the list.
        timer.current = setInterval(() => {
          const past = at.finger < EDGE ? at.finger - EDGE : at.finger > at.height - EDGE ? at.finger - at.height + EDGE : 0;
          const most = Math.max(0, at.rows.length * ROW - at.height);
          const next = Math.max(0, Math.min(most, at.offset + Math.max(-EDGE, Math.min(EDGE, past)) * 0.35));
          if (!past || next === at.offset) return;
          at.offset = next;
          list.current?.scrollToOffset({ offset: next, animated: false });
          place();
        }, 16);
      },
      onPanResponderMove: (_, g) => {
        if (at.from < 0) return;
        at.finger = start + g.dy;
        place();
      },
      onPanResponderRelease: () => end(true),
      onPanResponderTerminate: () => end(false),
    });
  }, [top]);

  const index = chosen ? rows.findIndex((r) => r.id === chosen) : -1;
  const shiftTo = (to: number) => {
    setRows(move(rows, index, to));
    setChanged(true);
    const { offset, height } = live.current;
    const y = to * ROW;
    if (y < offset || y + ROW > offset + height) list.current?.scrollToOffset({ offset: Math.max(0, y - height / 2), animated: true });
  };

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', paddingTop: edge.top + 4, paddingBottom: edge.bottom + 12 }}>
      <SheetHead left="Cancel" onLeft={onClose} right="Save" disabled={!changed} onRight={() => { job.onSave(rows.map((r) => r.id)); onClose(); }} />
      <T accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28, paddingHorizontal: 16 }}>{job.title}</T>
      <T dim style={{ paddingHorizontal: 16, paddingBottom: 8 }}>Drag the lines on the right, or tap a title to move it.</T>
      <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => { live.current.height = e.nativeEvent.layout.height; }}>
        <FlatList
          ref={list}
          data={rows}
          extraData={[drag, chosen]}
          keyExtractor={(r) => r.id}
          getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })}
          initialNumToRender={20}
          bounces={false}
          overScrollMode="never"
          scrollEventThrottle={16}
          onScroll={(e) => { if (live.current.from < 0) live.current.offset = e.nativeEvent.contentOffset.y; }}
          renderItem={({ item, index: i }) => {
            const shift = !drag || i === drag.from ? 0 : i > drag.from && i <= drag.to ? -ROW : i < drag.from && i >= drag.to ? ROW : 0;
            return (
              <Line item={item} number={job.ranked ? i + 1 : undefined} chosen={item.id === chosen} hidden={drag?.from === i} shift={shift} onPress={(id) => setChosen(id === chosen ? undefined : id)} />
            );
          }}
        />
        {drag && (
          <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, transform: [{ translateY: top }], borderWidth: 1, borderColor: '#fff', backgroundColor: LINE }}>
            <View style={{ height: ROW - 2, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 15, paddingRight: 63 }}>
              {job.ranked && <T style={{ minWidth: 24 }}>{drag.to + 1}</T>}
              <T numberOfLines={1} style={[{ flex: 1 }, rows[drag.from]?.gold && { color: GOLD, fontWeight: '700' }]}>{rows[drag.from]?.label}</T>
              <T style={rows[drag.from]?.gold && { color: GOLD }}>{rows[drag.from]?.note}</T>
            </View>
            <Grip />
          </Animated.View>
        )}
        {/* Beside the list rather than inside it, so a drag never turns into a scroll. */}
        <View testID="handles" {...responder.panHandlers} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 60 }} />
      </View>
      {index >= 0 && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, borderTopWidth: 1, borderColor: LINE }}>
          <Press disabled={index === 0} onPress={() => shiftTo(0)}><T>To top</T></Press>
          <Press disabled={index === 0} onPress={() => shiftTo(index - 1)}><T>Up</T></Press>
          <Press disabled={index === rows.length - 1} onPress={() => shiftTo(index + 1)}><T>Down</T></Press>
          <Press disabled={index === rows.length - 1} onPress={() => shiftTo(rows.length - 1)}><T>To bottom</T></Press>
        </View>
      )}
    </View>
  );
}
