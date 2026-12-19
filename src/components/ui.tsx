import { useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  type RefreshControlProps,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Text, TextInput } from './Text';
import { t } from '../lib/i18n';
import { useSession } from '../lib/session';
import { colors, fs, onColor, radius, readable, space, themed, type Palette } from '../lib/theme';
import { Glyph, Icon, type IconName } from './Icon';

export { colors };

/** En iOS un Modal solo se muestra en vertical si no se le dicen las demás orientaciones. */
export const MODAL_ORIENTATIONS = ['portrait', 'landscape-left', 'landscape-right'] as const;


/**
 * Deslizar hacia abajo desde arriba del todo sincroniza, en cualquier pantalla con lista o desplazamiento.
 *
 * En Android la ScrollView clona este elemento y le pasa el estilo y, como hijo, la propia lista: hay que
 * entregárselos a RefreshControl o la pantalla se queda vacía.
 */
export function SyncRefresh(props: Partial<RefreshControlProps>) {
  const { syncNow } = useSession();
  const [refreshing, setRefreshing] = useState(false);
  return (
    <RefreshControl
      {...props}
      refreshing={refreshing}
      tintColor={colors.primary}
      colors={[colors.primary]}
      onRefresh={async () => {
        setRefreshing(true);
        try {
          await syncNow();
        } finally {
          setRefreshing(false);
        }
      }}
    />
  );
}

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={styles.screen}>{children}</View>;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
      refreshControl={<SyncRefresh />}
    >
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
      <View style={{ marginBottom: space.md }}>
        {label ? <Label>{label}</Label> : null}
        <TextInput placeholderTextColor={colors.muted} style={[styles.input, style]} {...rest} />
      </View>
    );
  }
  return (
    <View style={{ marginBottom: space.md }}>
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
          <Icon name={visible ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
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
  icon,
}: {
  title: string;
  /** Icono delante del título (o solo, si el título está vacío). */
  icon?: IconName;
  /** Para lectores de pantalla, si el título es solo un símbolo. */
  accessibilityLabel?: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  small?: boolean;
}) {
  const bg = kind === 'primary' ? colors.primary : kind === 'danger' ? colors.danger : colors.card;
  const fg = kind === 'secondary' ? colors.primary : onColor(bg);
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
      <View style={styles.buttonInner}>
        {icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} strokeWidth={2} /> : null}
        {title ? <Text style={[styles.buttonText, { color: fg }, small && { fontSize: fs.sm }]}>{title}</Text> : null}
      </View>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  color,
  emoji,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  color?: string | null;
  /** Icono de una categoría, evento u objetivo (un emoji, que se dibuja con su icono de línea si lo tiene). */
  emoji?: string | null;
  icon?: IconName;
}) {
  const selectedBg = color ?? colors.primary;
  const fg = selected ? onColor(selectedBg) : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        selected && { backgroundColor: selectedBg, borderColor: selectedBg },
      ]}
    >
      {emoji || icon ? (
        <View style={styles.chipInner}>
          {icon ? <Icon name={icon} size={15} color={fg} /> : <Glyph emoji={emoji} size={15} color={selected ? fg : (color ?? colors.muted)} />}
          <Text style={[styles.chipText, selected && { color: fg }]}>{label}</Text>
        </View>
      ) : (
        <Text style={[styles.chipText, selected && { color: fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={styles.chipRow}>{children}</View>;
}

/**
 * Fila de una lista agrupada en tarjeta: las filas de una misma sección van
 * juntas en una tarjeta, separadas por una línea fina.
 */
export function GroupedRow({ first, last, children }: { first: boolean; last: boolean; children: ReactNode }) {
  return (
    <View style={[styles.groupedRow, first ? styles.groupedFirst : styles.groupedSep, last && styles.groupedLast]}>{children}</View>
  );
}

/** Estado vacío de una lista: icono en un círculo, un título corto y, si hace falta, una explicación. */
export function EmptyState({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={26} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.emptyText}>{text}</Text> : null}
    </View>
  );
}

/** Buscador: campo con la lupa delante y una X para borrar lo escrito. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  style,
}: {
  value: string;
  onChangeText: (q: string) => void;
  placeholder: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.search, style]}>
      <Icon name="search" size={18} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={placeholder}
        style={styles.searchInput}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Borrar la búsqueda')}>
          <Icon name="x" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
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
  emoji,
}: {
  label: string;
  /** Icono de la categoría o del evento. */
  emoji?: string | null;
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
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {emoji ? <Glyph emoji={emoji} size={15} color={color ?? colors.muted} /> : null}
          <Text style={{ flexShrink: 1, color: colors.text, fontSize: fs.md }} numberOfLines={1}>
            {label}
          </Text>
        </View>
        <Text style={{ color: colors.text, fontSize: fs.md, fontWeight: '600' }}>
          {value}
          {onPress ? <Text style={{ color: colors.muted }}>{'  ›'}</Text> : null}
        </Text>
      </View>
      <View style={{ height: 8, backgroundColor: colors.border, borderRadius: radius.xs, overflow: 'hidden' }}>
        <View style={{ width: pct, height: 8, backgroundColor: color ? readable(color) : colors.primary, borderRadius: radius.xs }} />
      </View>
      {sub ? <Text style={[styles.muted, { marginTop: 2, fontSize: fs.xs }]}>{sub}</Text> : null}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  screenContent: { padding: space.lg, paddingBottom: 96, alignItems: 'center' },
  maxWidth: { width: '100%', maxWidth: 720 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  label: { fontSize: fs.sm, color: colors.muted, marginBottom: space.xs + 2, fontWeight: '500' },
  muted: { color: colors.muted, fontSize: fs.sm },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md - 1,
    minHeight: 44,
    fontSize: fs.lg,
    color: colors.text,
  },
  passwordWrap: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 48 },
  passwordToggle: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 44, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 44, paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  buttonSmall: { minHeight: 36, paddingVertical: space.sm, paddingHorizontal: space.md },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  buttonText: { fontSize: fs.md, fontWeight: '600' },
  chip: {
    paddingVertical: space.sm - 1,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  empty: { alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.xl, gap: space.sm },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  emptyTitle: { fontSize: fs.lg, fontWeight: '600', color: colors.text, textAlign: 'center' },
  emptyText: { fontSize: fs.sm, color: colors.muted, textAlign: 'center', maxWidth: 360 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  // en la web, sin el recuadro de foco del navegador: el borde del buscador ya marca el campo
  searchInput: { flex: 1, fontSize: fs.md, color: colors.text, paddingVertical: space.sm + 2, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
  groupedRow: {
    backgroundColor: colors.card,
    paddingHorizontal: space.md + 2,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  groupedFirst: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  groupedSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  groupedLast: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  chipInner: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  chipText: { fontSize: fs.sm, fontWeight: '500', color: colors.text },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  sectionTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: space.sm,
    marginBottom: space.sm,
  },
  sectionTitleText: { fontSize: fs.lg, fontWeight: '600', color: colors.text },
});

const currentStyles = themed(makeStyles);

/** Estilos compartidos; siempre los del tema en uso. */
export const styles = new Proxy({} as ReturnType<typeof makeStyles>, {
  get: (_, key) => currentStyles()[key as keyof ReturnType<typeof makeStyles>],
});
