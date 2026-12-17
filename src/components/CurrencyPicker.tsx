import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from './Text';
import { CURRENCIES, currencyInfo } from '../lib/currencies';
import { Sheet } from './Sheet';
import { colors, Muted, styles } from './ui';
import { t } from '../lib/i18n';
import { fs, radius } from '../lib/theme';
import { Icon } from './Icon';

/** Botón con la moneda elegida que abre la lista con banderas. */
export function CurrencyPicker({
  value,
  onChange,
  suggested = [],
  allowNone,
  noneLabel = 'Ninguna',
}: {
  value: string | null;
  onChange: (code: string | null) => void;
  /** Monedas que se muestran primero (la del evento, la principal, la última usada). */
  suggested?: (string | null | undefined)[];
  allowNone?: boolean;
  noneLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const info = value ? currencyInfo(value) : null;
  const top = Array.from(new Set(suggested.filter((c): c is string => !!c)));
  const term = q.trim().toLowerCase();
  const matches = (c: { code: string; name: string }) =>
    !term || c.code.toLowerCase().includes(term) || t(c.name).toLowerCase().includes(term);
  const rest = CURRENCIES.filter((c) => !top.includes(c.code) && matches(c));
  const custom = /^[a-z]{3}$/.test(term) && !CURRENCIES.some((c) => c.code.toLowerCase() === term) ? term.toUpperCase() : null;

  const pick = (c: string | null) => {
    onChange(c);
    setOpen(false);
    setQ('');
  };

  const row = (code: string, key: string) => {
    const c = currencyInfo(code);
    const selected = code === value;
    return (
      <Pressable
        key={key}
        onPress={() => pick(code)}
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
        <Text style={{ fontSize: fs.xxl }}>{c.flag}</Text>
        <Text style={{ fontWeight: '700', width: 44, color: colors.text }}>{c.code}</Text>
        <Text style={{ flex: 1, color: colors.text }}>{t(c.name)}</Text>
        {!c.auto ? <Muted>{t('cambio manual')}</Muted> : null}
      </Pressable>
    );
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('Elegir moneda')}
        style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' }]}
      >
        {info?.flag ? <Text style={{ fontSize: fs.xl }}>{info.flag}</Text> : <Icon name="globe" size={20} color={colors.muted} />}
        <Text style={{ fontSize: fs.lg, fontWeight: '600', color: colors.text }}>{info?.code ?? noneLabel}</Text>
        <Icon name="chevronDown" size={16} color={colors.muted} />
      </Pressable>
      <Sheet
        visible={open}
        title={t('Moneda')}
        onClose={() => setOpen(false)}
        header={
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t('Buscar: euro, EUR, peso…')}
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            style={[styles.input, { marginBottom: 4 }]}
          />
        }
      >
        {allowNone && !term ? (
          <Pressable onPress={() => pick(null)} style={{ paddingVertical: 10, paddingHorizontal: 8 }}>
            <Text style={{ color: colors.primary }}>{noneLabel}</Text>
          </Pressable>
        ) : null}
        {top.filter((c) => matches(currencyInfo(c))).map((c) => row(c, `top-${c}`))}
        {top.length && rest.length ? <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 8 }} /> : null}
        {rest.map((c) => row(c.code, c.code))}
        {custom ? row(custom, 'custom') : null}
      </Sheet>
    </>
  );
}
