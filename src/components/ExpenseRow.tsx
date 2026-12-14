import { router } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, Text, View } from 'react-native';
import { HintText } from './Hint';
import { localTime } from '../lib/dates';
import { DEFAULT_LIST_FIELDS, type ListField } from '../lib/listFields';
import { flagFor } from '../lib/places';
import { store } from '../lib/db';
import { formatMoney, plural } from '../lib/money';
import { memberName, myShareIn } from '../lib/splits';
import { spreadDays } from '../lib/spread';
import type { Expense } from '../lib/types';
import { colors } from './ui';
import { categoryName, t } from '../lib/i18n';

interface Seg {
  text: string;
  hint?: string;
}

export function ExpenseRow({ e, showEvent = true }: { e: Expense; showEvent?: boolean }) {
  const known = store.get('categories', e.category_id);
  // gasto de otro miembro del grupo: su categoría solo está copiada en el gasto
  const cat = known ?? (e.category_snapshot ? { ...e.category_snapshot, kind: undefined } : undefined);
  const mer = store.get('merchants', e.merchant_id) ?? (e.merchant_name ? { name: e.merchant_name } : undefined);
  const group = store.group(e.group_id);
  const me = store.settings.userId;
  const myPart = group ? myShareIn(e, me, e.currency) : null;
  const payer = group ? (e.paid_by === me ? t('tú') : memberName(group, e.paid_by, me)) : '';
  // datos del gasto compartido como íconos: tocarlos explica qué son
  const shared: Seg[] = group
    ? [
        { text: `👥 ${group.name}`, hint: t('Compartido en el grupo «{name}»', { name: group.name }) },
        { text: `💳 ${payer}`, hint: e.paid_by === me ? t('Pagaste tú') : t('Pagó {who}', { who: payer }) },
        ...(myPart != null
          ? [{ text: `👤 ${formatMoney(myPart, e.currency)}`, hint: t('Tu parte: {x}', { x: formatMoney(myPart, e.currency) }) }]
          : []),
      ]
    : [];
  const ev = store.get('events', e.event_id);
  const title = e.name || mer?.name || (cat ? categoryName(cat) : null) || t('Gasto');
  const income = cat?.kind === 'income';
  const fields = store.settings.listFields ?? DEFAULT_LIST_FIELDS;
  const place = [e.city, e.city ? null : e.region, e.country && !e.city ? e.country : null].filter(Boolean).join(', ');
  const parts: Record<ListField, string | null> = {
    note: e.note,
    place: place ? `${flagFor(e.country_code, e.country)} ${place}` : null,
    category: cat && categoryName(cat) !== title ? `${cat.icon ? cat.icon + ' ' : ''}${categoryName(cat)}` : null,
    merchant: mer && mer.name !== title ? mer.name : null,
    event: showEvent && ev && !ev.deleted_at ? `${ev.icon ?? '🧳'} ${ev.name}` : null,
    time: localTime(e.spent_at),
    currency: null,
  };
  const n = spreadDays(e);
  const flags: Seg[] = [
    ...(n > 1 ? [{ text: `↔ ${n}`, hint: t('Repartido en {n}', { n: plural(n, 'día', 'días') }) }] : []),
    ...(e.exclude_from_average ? [{ text: '⊘', hint: t('No cuenta en el promedio diario') }] : []),
    ...(e.receipt_id ? [{ text: '🧾', hint: t('Con recibo') }] : []),
  ];
  const segs: Seg[] = [
    ...shared,
    ...flags,
    ...fields.map((f) => parts[f]).filter((x): x is string => !!x).map((text) => ({ text })),
  ];
  const showConverted = fields.includes('currency') && e.currency !== e.base_currency;
  return (
    <Pressable
      onPress={() => router.push(`/expense/${e.id}`)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        gap: 12,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: (cat?.color ?? '#999') + '22',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 18 }}>{cat?.icon ?? '💸'}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, color: colors.text, fontWeight: '600' }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={2}>
          {segs.map((s, i) => (
            <Fragment key={i}>
              {i ? ' · ' : ''}
              {s.hint ? <HintText hint={s.hint}>{s.text}</HintText> : s.text}
            </Fragment>
          ))}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: e.amount < 0 || income ? colors.ok : colors.text }}>
          {income ? '+' : ''}
          {formatMoney(e.amount, e.currency)}
        </Text>
        {showConverted ? (
          <Text style={{ fontSize: 12, color: e.amount_base == null ? colors.warn : colors.muted }}>
            {e.amount_base == null ? t('sin convertir') : `≈ ${formatMoney(e.amount_base, e.base_currency)}`}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
