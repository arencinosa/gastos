import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { Sheet } from './Sheet';
import { colors, Muted } from './ui';
import { Icon, type IconName } from './Icon';
import { t } from '../lib/i18n';
import { fs, radius } from '../lib/theme';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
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
}: {
  label: string;
  value: T | null;
  options: SelectOption<T>[];
  onChange: (v: T | null) => void;
  /** Si se da, se puede dejar sin valor y así se llama esa opción. */
  noneLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value) ?? null;
  const pick = (v: T | null) => {
    onChange(v);
    setOpen(false);
  };
  const row = (key: string, v: T | null, text: string, icon?: IconName, hint?: string) => {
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
        <View style={{ width: 22, alignItems: 'center' }}>{icon ? <Icon name={icon} size={20} color={colors.text} /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: fs.md }}>{text}</Text>
          {hint ? <Muted>{hint}</Muted> : null}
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
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${current?.label ?? noneLabel ?? ''}`}
          hitSlop={6}
          style={({ pressed }) => ({
            flex: 1,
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
          {current?.icon ? <Icon name={current.icon} size={18} color={colors.text} /> : null}
          <Text style={{ fontSize: fs.md, fontWeight: '600', color: current ? colors.text : colors.muted }}>
            {current?.label ?? noneLabel ?? t('Elegir')}
          </Text>
          <Icon name="chevronDown" size={16} color={colors.muted} />
        </Pressable>
      </View>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {noneLabel != null ? row('none', null, noneLabel) : null}
        {options.map((o) => row(o.value, o.value, o.label, o.icon, o.hint))}
      </Sheet>
    </>
  );
}
