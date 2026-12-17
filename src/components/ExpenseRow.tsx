import { router } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { HintText } from './Hint';
import { formatShortDay, localDay, localTime } from '../lib/dates';
import { effectiveListFields, type ListField } from '../lib/listFields';
import { flagFor } from '../lib/places';
import { store } from '../lib/db';
import { formatMoney, plural } from '../lib/money';
import { memberName, myShareIn } from '../lib/splits';
import { spreadDays } from '../lib/spread';
import { formatTags } from '../lib/tags';
import type { Expense } from '../lib/types';
import { colors } from './ui';
import { categoryName, t } from '../lib/i18n';
import { fs } from '../lib/theme';

interface Seg {
  text: string;
  hint?: string;
}

export function ExpenseRow({
  e,
  showEvent = true,
  showDate = false,
  hide = [],
  selected,
  onPress,
  onLongPress,
}: {
  e: Expense;
  showEvent?: boolean;
  /** Fecha corta al principio: en las listas que no se agrupan por día. */
  showDate?: boolean;
  /** Datos que ya dice el encabezado de la sección. */
  hide?: ListField[];
  /** Modo selección: marcado (true) o no (false); undefined fuera de ese modo. */
  selected?: boolean;
  /** Por defecto abre el gasto. */
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const known = store.get('categories', e.category_id);
  // gasto de otro miembro del grupo: su categoría solo está copiada en el gasto
  const cat = known ?? (e.category_snapshot ? { ...e.category_snapshot, kind: undefined } : undefined);
  const mer = store.get('merchants', e.merchant_id) ?? (e.merchant_name ? { name: e.merchant_name } : undefined);
  const group = store.group(e.group_id);
  const me = store.settings.userId;
  const myPart = group ? myShareIn(e, me, e.currency) : null;
  const payer = group ? (e.paid_by === me ? t('tú') : memberName(group, e.paid_by, me)) : '';
  const ev = store.get('events', e.event_id);
  const title = e.name || mer?.name || (cat ? categoryName(cat) : null) || t('Gasto');
  const income = cat?.kind === 'income';
  const fields = effectiveListFields(store.settings.listFields, store.settings.listFieldsVersion).filter(
    (f) => !hide.includes(f) && (showEvent || f !== 'event'),
  );
  const place = [e.city, e.city ? null : e.region, e.country && !e.city ? e.country : null].filter(Boolean).join(', ');
  const n = spreadDays(e);
  // los datos que se muestran como íconos llevan una explicación al tocarlos
  const parts: Record<ListField, Seg | null> = {
    group: group ? { text: `👥 ${group.name}`, hint: t('Compartido en el grupo «{name}»', { name: group.name }) } : null,
    paidBy: group ? { text: `💳 ${payer}`, hint: e.paid_by === me ? t('Pagaste tú') : t('Pagó {who}', { who: payer }) } : null,
    myShare:
      myPart != null
        ? { text: `👤 ${formatMoney(myPart, e.currency)}`, hint: t('Tu parte: {x}', { x: formatMoney(myPart, e.currency) }) }
        : null,
    spread: n > 1 ? { text: `↔ ${n}`, hint: t('Repartido en {n}', { n: plural(n, 'día', 'días') }) } : null,
    noAverage: e.exclude_from_average ? { text: '⊘', hint: t('No cuenta en el promedio diario') } : null,
    note: e.note ? { text: e.note } : null,
    tags: e.tags?.length ? { text: formatTags(e.tags) } : null,
    place: place ? { text: `${flagFor(e.country_code, e.country)} ${place}` } : null,
    category: cat && categoryName(cat) !== title ? { text: `${cat.icon ? cat.icon + ' ' : ''}${categoryName(cat)}` } : null,
    merchant: mer && mer.name !== title ? { text: mer.name } : null,
    event: ev && !ev.deleted_at ? { text: `${ev.icon ?? '🧳'} ${ev.name}` } : null,
    time: { text: localTime(e.spent_at) },
    currency: null,
  };
  const segs: Seg[] = [
    ...(e.pending ? [{ text: `⏳ ${t('En camino')}`, hint: t('El banco aún no lo ha confirmado: el importe puede cambiar o anularse.') }] : []),
    ...(showDate ? [{ text: formatShortDay(localDay(e.spent_at)) }] : []),
    ...fields.map((f) => parts[f]).filter((x): x is Seg => !!x),
    ...(e.receipt_id ? [{ text: '🧾', hint: t('Con recibo') }] : []),
    ...(e.recurring_id ? [{ text: '🔁', hint: t('Gasto recurrente') }] : []),
  ];
  // pendiente en el banco: más claro, como algo que aún no es del todo real
  const faded = e.pending ? { opacity: 0.5 } : null;
  const showConverted = fields.includes('currency') && e.currency !== e.base_currency;
  return (
    <Pressable
      onPress={onPress ?? (() => router.push(`/expense/${e.id}`))}
      onLongPress={onLongPress}
      accessibilityState={selected != null ? { checked: selected } : undefined}
      accessibilityRole={selected != null ? 'checkbox' : undefined}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        gap: 12,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {selected != null ? (
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            borderWidth: 2,
            borderColor: selected ? colors.primary : colors.border,
            backgroundColor: selected ? colors.primary : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: fs.xl, color: '#fff', fontWeight: '700' }}>{selected ? '✓' : ''}</Text>
        </View>
      ) : (
        <View
          style={[
            {
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: (cat?.color ?? '#999') + '22',
              alignItems: 'center',
              justifyContent: 'center',
            },
            faded,
          ]}
        >
          <Text style={{ fontSize: fs.xl }}>{cat?.icon ?? '💸'}</Text>
        </View>
      )}
      <View style={[{ flex: 1 }, faded]}>
        <Text style={{ fontSize: fs.md, color: colors.text, fontWeight: '600', fontStyle: e.pending ? 'italic' : 'normal' }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ fontSize: fs.xs, color: colors.muted }} numberOfLines={2}>
          {segs.map((s, i) => (
            <Fragment key={i}>
              {i ? ' · ' : ''}
              {s.hint ? <HintText hint={s.hint}>{s.text}</HintText> : s.text}
            </Fragment>
          ))}
        </Text>
      </View>
      <View style={[{ alignItems: 'flex-end' }, faded]}>
        <Text style={{ fontSize: fs.md, fontWeight: '700', fontStyle: e.pending ? 'italic' : 'normal', color: e.amount < 0 || income ? colors.ok : colors.text }}>
          {income ? '+' : ''}
          {formatMoney(e.amount, e.currency)}
        </Text>
        {showConverted ? (
          <Text style={{ fontSize: fs.xs, color: e.amount_base == null ? colors.warn : colors.muted }}>
            {e.amount_base == null ? t('sin convertir') : `≈ ${formatMoney(e.amount_base, e.base_currency)}`}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
