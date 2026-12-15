import { useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { t } from '../lib/i18n';
import { colors, themed, type Palette } from '../lib/theme';

export { colors };

/** En iOS un Modal solo se muestra en vertical si no se le dicen las demás orientaciones. */
export const MODAL_ORIENTATIONS = ['portrait', 'landscape-left', 'landscape-right'] as const;


export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={styles.screen}>{children}</View>;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
      <View style={styles.maxWidth}>{children}</View>
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

/**
 * Campo de texto con etiqueta. Si es una contraseña (`secureTextEntry`), lleva
 * un botón con un ojo para mostrarla u ocultarla.
 */
export function Field(props: TextInputProps & { label?: string }) {
  const { label, style, secureTextEntry, ...rest } = props;
  const [visible, setVisible] = useState(false);
  if (!secureTextEntry) {
    return (
      <View style={{ marginBottom: 12 }}>
        {label ? <Label>{label}</Label> : null}
        <TextInput placeholderTextColor={colors.muted} style={[styles.input, style]} {...rest} />
      </View>
    );
  }
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Label>{label}</Label> : null}
      <View style={styles.passwordWrap}>
        <TextInput
          placeholderTextColor={colors.muted}
          style={[styles.input, styles.passwordInput, style]}
          autoCapitalize="none"
          autoCorrect={false}
          {...rest}
          secureTextEntry={!visible}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? t('Ocultar contraseña') : t('Mostrar contraseña')}
          accessibilityState={{ selected: visible }}
          hitSlop={8}
          onPress={() => setVisible((v) => !v)}
          style={({ pressed }) => [styles.passwordToggle, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.passwordToggleIcon, !visible && { opacity: 0.55 }]}>{visible ? '🙈' : '👁️'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  small,
  accessibilityLabel,
}: {
  title: string;
  /** Para lectores de pantalla, si el título es solo un símbolo. */
  accessibilityLabel?: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  small?: boolean;
}) {
  const bg = kind === 'primary' ? colors.primary : kind === 'danger' ? colors.danger : colors.card;
  const fg = kind === 'secondary' ? colors.primary : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        kind === 'secondary' && { borderWidth: 1, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.buttonText, { color: fg }, small && { fontSize: 14 }]}>{title}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  color,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  color?: string | null;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        selected && { backgroundColor: color ?? colors.primary, borderColor: color ?? colors.primary },
      ]}
    >
      <Text style={[styles.chipText, selected && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={styles.chipRow}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>{children}</View>;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <Text style={styles.sectionTitleText}>{children}</Text>
      {right}
    </View>
  );
}

/** Barra horizontal proporcional al máximo: el "gráfico simple" de balances. */
export function BarRow({
  label,
  value,
  fraction,
  color,
  sub,
  onPress,
}: {
  label: string;
  value: string;
  fraction: number;
  color?: string | null;
  sub?: string;
  onPress?: () => void;
}) {
  const pct = `${Math.max(2, Math.min(100, fraction * 100))}%` as const;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, gap: 8 }}>
        <Text style={{ flex: 1, color: colors.text, fontSize: 14 }} numberOfLines={1}>
          {label}
        </Text>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>
          {value}
          {onPress ? <Text style={{ color: colors.muted }}>{'  ›'}</Text> : null}
        </Text>
      </View>
      <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' }}>
        <View style={{ width: pct, height: 8, backgroundColor: color ?? colors.primary, borderRadius: 4 }} />
      </View>
      {sub ? <Text style={[styles.muted, { marginTop: 2, fontSize: 12 }]}>{sub}</Text> : null}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  screenContent: { padding: 16, paddingBottom: 96, alignItems: 'center' },
  maxWidth: { width: '100%', maxWidth: 720 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  label: { fontSize: 13, color: colors.muted, marginBottom: 6, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  passwordWrap: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 48 },
  passwordToggle: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 44, alignItems: 'center', justifyContent: 'center' },
  passwordToggleIcon: { fontSize: 18 },
  button: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center' },
  buttonSmall: { paddingVertical: 8, paddingHorizontal: 12 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipText: { fontSize: 14, color: colors.text },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  sectionTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 8,
  },
  sectionTitleText: { fontSize: 15, fontWeight: '700', color: colors.text },
});

const currentStyles = themed(makeStyles);

/** Estilos compartidos; siempre los del tema en uso. */
export const styles = new Proxy({} as ReturnType<typeof makeStyles>, {
  get: (_, key) => currentStyles()[key as keyof ReturnType<typeof makeStyles>],
});
