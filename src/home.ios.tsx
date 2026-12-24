import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { HomeDay, NextWidget, PickWidget } from './insights';

// Each widget runs by itself, away from the app. It can use only what is passed to it and
// the pieces from @expo/ui: no constants or helpers from this file.

const Pick = createWidget('TonightsPick', (props: PickWidget, env: WidgetEnvironment) => {
  'widget';
  const small = env.widgetFamily === 'systemSmall';
  return (
    <VStack
      alignment="leading"
      spacing={4}
      modifiers={[
        frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }),
        containerBackground('#000000', 'widget'),
        widgetURL(props.url || 'reel://pick'),
      ]}
    >
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#8e8e93')]}>Tonight's pick</Text>
      <Spacer />
      <Text
        modifiers={[
          font({ size: small ? 19 : 26, weight: props.gold ? 'bold' : 'regular' }),
          foregroundStyle(props.gold ? '#ffd60a' : '#ffffff'),
          lineLimit(small ? 4 : 2),
        ]}
      >
        {props.title || 'Open Reel to start'}
      </Text>
      <Text modifiers={[font({ size: 13 }), foregroundStyle('#ffffff'), lineLimit(2)]}>{props.detail || ' '}</Text>
    </VStack>
  );
});

const Next = createWidget('NextEpisodes', (props: NextWidget, env: WidgetEnvironment) => {
  'widget';
  const small = env.widgetFamily === 'systemSmall';
  const rows = props.rows || [{ title: 'Open Reel to start', detail: '' }];
  return (
    <VStack
      alignment="leading"
      spacing={small ? 6 : 8}
      modifiers={[
        frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }),
        containerBackground('#000000', 'widget'),
        widgetURL('reel://next'),
      ]}
    >
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#8e8e93')]}>Next episodes</Text>
      {rows.map((row, i) => (
        <HStack key={i} spacing={8}>
          <Text modifiers={[font({ size: small ? 14 : 16 }), foregroundStyle('#ffffff'), lineLimit(small ? 2 : 1)]}>{row.title}</Text>
          <Spacer />
          {small ? null : <Text modifiers={[font({ size: 14 }), foregroundStyle('#ffffff'), lineLimit(1)]}>{row.detail || ' '}</Text>}
        </HStack>
      ))}
      <Spacer />
      {props.more && !small ? <Text modifiers={[font({ size: 12 }), foregroundStyle('#8e8e93')]}>{props.more}</Text> : null}
    </VStack>
  );
});

const midnight = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Hands the coming days to iOS, which changes the widgets at midnight without the app. */
export function showOnHome(days: HomeDay[]) {
  Pick.updateTimeline(days.map((d) => ({ date: midnight(d.date), props: d.pick })));
  Next.updateTimeline(days.map((d) => ({ date: midnight(d.date), props: d.next })));
}
