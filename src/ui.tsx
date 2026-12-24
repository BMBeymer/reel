import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';

export const DIM = '#9a9a9a';
export const LINE = '#262626';
/** Titles marked as particularly interested. */
export const GOLD = '#ffd60a';

export const T = ({ style, dim, ...props }: TextProps & { dim?: boolean }) => (
  <Text maxFontSizeMultiplier={1.5} {...props} style={[styles.text, dim && { color: DIM }, style]} />
);

export const Label = ({ children }: { children: ReactNode }) => (
  <T dim accessibilityRole="header" style={styles.label}>
    {children}
  </T>
);

export function Press({
  children, onPress, label, selected, disabled, style,
}: {
  children: ReactNode;
  onPress: () => void;
  label?: string;
  selected?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.press, style, (pressed || disabled) && { opacity: 0.45 }]}
    >
      {children}
    </Pressable>
  );
}

/** A plain text action. */
export const Action = ({ title, ...props }: { title: string; onPress: () => void; disabled?: boolean }) => (
  <Press {...props} style={styles.action}>
    <T>{title}</T>
  </Press>
);

/** A row of words where the chosen one is white and the rest are grey. */
export function Choices<V extends string>({
  options, value, onChange,
}: {
  options: readonly V[];
  value: V | undefined;
  onChange: (v: V) => void;
}) {
  return (
    <View style={styles.choices}>
      {options.map((o) => (
        <Press key={o} selected={o === value} onPress={() => onChange(o)}>
          <T dim={o !== value}>{o}</T>
        </Press>
      ))}
    </View>
  );
}

export const Field = ({ style, ...props }: TextInputProps) => (
  <TextInput
    placeholderTextColor={DIM}
    keyboardAppearance="dark"
    selectionColor="#fff"
    autoCorrect={false}
    maxFontSizeMultiplier={1.5}
    {...props}
    style={[styles.text, styles.field, style]}
  />
);

/** Like Choices, but any number can be on. */
export function Toggles({ options, value, onChange }: {
  options: readonly string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <View style={styles.choices}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <Press key={o} selected={on} onPress={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}>
            <T dim={!on} style={on && { fontWeight: '700' }}>{o}</T>
          </Press>
        );
      })}
    </View>
  );
}

export type Cell = { text?: string; width: number };
export const YEAR = 48;
export const RATING = 42;
export const DATE = 54;
export const WHERE = 88;

/** Column titles. Tapping one sorts by it, and tapping again turns it around. */
export function Heads<C extends string>({ columns, sort, onSort }: {
  columns: { by?: C; text: string; width?: number }[];
  sort?: { by: string; desc: boolean };
  onSort?: (by: C) => void;
}) {
  return (
    <View style={styles.heads}>
      {columns.map((c) => {
        const on = !!c.by && sort?.by === c.by;
        const text = (
          <T dim={!on} maxFontSizeMultiplier={1.1} style={[styles.head, !!c.width && { textAlign: 'right' }]}>
            {c.text + (on ? (sort!.desc ? ' ↓' : ' ↑') : '')}
          </T>
        );
        const size = c.width ? { width: c.width } : { flex: 1 };
        return c.by && onSort ? (
          <Press
            key={c.text}
            label={`Sort by ${c.text.replace('\n', ' ')}`}
            selected={on}
            onPress={() => onSort(c.by!)}
            style={[size, { justifyContent: 'flex-end' }]}
          >
            {text}
          </Press>
        ) : (
          <View key={c.text} style={[size, { justifyContent: 'flex-end' }]}>{text}</View>
        );
      })}
    </View>
  );
}

/** One line of a list: the name, then a cell for each column. */
export function Row({
  title, cells, onPress, bold, gold, label, note,
}: {
  title: string;
  cells: Cell[];
  onPress: () => void;
  bold?: boolean;
  /** Yellow and bold, for something particularly interesting. */
  gold?: boolean;
  label?: string;
  /** A dim line under the title. */
  note?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.45 }]}
    >
      <View style={styles.title}>
        <T style={[(bold || gold) && { fontWeight: '700' }, gold && { color: GOLD }]}>{title}</T>
        {!!note && <T dim numberOfLines={1} style={{ fontSize: 13, lineHeight: 18 }}>{note}</T>}
      </View>
      {cells.map((c, i) => (
        <T key={i} maxFontSizeMultiplier={1.1} style={[styles.meta, { width: c.width }, gold && { color: GOLD }]}>{c.text}</T>
      ))}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  text: { color: '#fff', fontSize: 16, lineHeight: 22 },
  label: { fontSize: 13, lineHeight: 18, marginTop: 22, marginBottom: 6 },
  press: { minHeight: 40, justifyContent: 'center' },
  action: { minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: LINE },
  choices: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
  field: { minHeight: 44, minWidth: 0, borderBottomWidth: 1, borderColor: LINE, paddingVertical: 8, outlineWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 9, paddingHorizontal: 16 },
  heads: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 6, backgroundColor: '#000', borderBottomWidth: 1, borderColor: LINE },
  head: { fontSize: 12, lineHeight: 15 },
  title: { flex: 1 },
  meta: { fontSize: 14, paddingTop: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
