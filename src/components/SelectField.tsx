import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from './Text';
import { Sheet } from './Sheet';
import { colors, Muted, styles } from './ui';
import { Glyph, Icon, type IconName } from './Icon';
import { t } from '../lib/i18n';
import { fs, radius } from '../lib/theme';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  /** Ícono de categoría, evento u objetivo (un emoji, que se dibuja con su icono de línea si lo tiene). */
  emoji?: string | null;
  /** Color del ícono (el de la categoría). */
  color?: string | null;
  /** Título del grupo de opciones en la lista (p. ej. «Ingresos»). */
  section?: string;
  /** Explicación corta bajo la opción, en la lista. */
  hint?: string;
}

/**
 * «Etiqueta → valor»: una fila con la etiqueta y el valor elegido; al tocar el valor
 * se abre la lista de opciones (como la categoría o la moneda) en vez de mostrarlas todas.
 */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  noneLabel,
  placeholder,
  disabled,
}: {
  label: string;
  value: T | null;
  options: SelectOption<T>[];
  onChange: (v: T | null) => void;
  /** Si se da, se puede dejar sin valor y así se llama esa opción. */
  noneLabel?: string;
  /** Texto si no hay valor ni opción «ninguno» (p. ej. cuando otro campo manda). */
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  // con muchas opciones (categorías, eventos), un buscador arriba
  const searchable = options.length > 12;
  const term = q.trim().toLowerCase();
  const shown = term ? options.filter((o) => o.label.toLowerCase().includes(term)) : options;
  const current = options.find((o) => o.value === value) ?? null;
  const pick = (v: T | null) => {
    onChange(v);
    setOpen(false);
    setQ('');
  };
  const glyph = (o?: Pick<SelectOption<T>, 'icon' | 'emoji' | 'color'>, size = 20) =>
    o?.icon ? (
      <Icon name={o.icon} size={size} color={o.color ?? colors.text} />
    ) : o?.emoji ? (
      <Glyph emoji={o.emoji} size={size} color={o.color ?? colors.text} />
    ) : null;
  const row = (key: string, v: T | null, text: string, o?: SelectOption<T>) => {
    const selected = v === (current?.value ?? null);
    return (
      <Pressable
        key={key}
        onPress={() => pick(v)}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 10,
          paddingHorizontal: 8,
          borderRadius: radius.sm,
          backgroundColor: selected ? colors.primarySoft : pressed ? colors.border : 'transparent',
        })}
      >
        <View style={{ width: 22, alignItems: 'center' }}>{glyph(o)}</View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: fs.md }}>{text}</Text>
          {o?.hint ? <Muted>{o.hint}</Muted> : null}
        </View>
        {selected ? <Icon name="check" size={18} color={colors.primary} /> : null}
      </Pressable>
    );
  };

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, marginBottom: 8 }}>
        <Text style={{ color: colors.muted, fontSize: fs.sm, fontWeight: '500', flexShrink: 0 }}>{label}</Text>
        <Pressable
          onPress={() => setOpen(true)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${current?.label ?? noneLabel ?? placeholder ?? ''}`}
          hitSlop={6}
          style={({ pressed }) => ({
            flex: 1,
            opacity: disabled ? 0.5 : 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 8,
            paddingVertical: 8,
            paddingHorizontal: 10,
            borderRadius: radius.sm,
            backgroundColor: pressed ? colors.border : 'transparent',
          })}
        >
          {glyph(current ?? undefined, 18)}
          <Text style={{ fontSize: fs.md, fontWeight: '600', color: current ? colors.text : colors.muted, flexShrink: 1 }} numberOfLines={1}>
            {current?.label ?? noneLabel ?? placeholder ?? t('Elegir')}
          </Text>
          <Icon name="chevronDown" size={16} color={colors.muted} />
        </Pressable>
      </View>
      <Sheet
        visible={open}
        title={label}
        onClose={() => {
          setOpen(false);
          setQ('');
        }}
        header={
          searchable ? (
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t('Buscar')}
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              style={[styles.input, { marginBottom: 4 }]}
            />
          ) : undefined
        }
      >
        {noneLabel != null && !term ? row('none', null, noneLabel) : null}
        {shown.map((o, i) => (
          <View key={o.value}>
            {o.section && o.section !== shown[i - 1]?.section ? (
              <Text style={{ color: colors.muted, fontSize: fs.sm, fontWeight: '600', marginTop: 12, marginBottom: 4, paddingHorizontal: 8 }}>
                {o.section}
              </Text>
            ) : null}
            {row(o.value, o.value, o.label, o)}
          </View>
        ))}
      </Sheet>
    </>
  );
}
