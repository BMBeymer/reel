import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';

export const DIM = '#9a9a9a';
export const LINE = '#262626';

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
      hitSlop={6}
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

/** One line of a list: name, where or when, rating, watch date. */
export function Row({
  title, where, rating, date, onPress, columns = true,
}: {
  title: string;
  where?: string;
  rating?: string;
  date?: string;
  onPress: () => void;
  columns?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.45 }]}
    >
      <T style={styles.title}>{title}</T>
      <T maxFontSizeMultiplier={1.15} style={[styles.meta, { maxWidth: 96 }]}>{where}</T>
      {columns && (
        <>
          <T maxFontSizeMultiplier={1.15} style={[styles.meta, { width: 34 }]}>{rating}</T>
          <T maxFontSizeMultiplier={1.15} style={[styles.meta, { width: 46 }]}>{date}</T>
        </>
      )}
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
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingVertical: 9, paddingHorizontal: 16 },
  title: { flex: 1 },
  meta: { fontSize: 14, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
