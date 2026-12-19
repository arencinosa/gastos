import { router } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { HintText } from './Hint';
import { CategoryBadge, Icon, InlineIcon, type IconName } from './Icon';
import { formatDay, formatShortDay, localDay, localTime } from '../lib/dates';
import { effectiveListFields, isBankDescriptor, type ListField } from '../lib/listFields';
import { flagFor } from '../lib/places';
import { store } from '../lib/db';
import { formatMoney, plural } from '../lib/money';
import { memberName, myShareIn } from '../lib/splits';
import { spreadDays } from '../lib/spread';
import { formatTags } from '../lib/tags';
import type { Expense } from '../lib/types';
import { colors } from './ui';
import { categoryName, t } from '../lib/i18n';
import { fs, onColor, tabularNums } from '../lib/theme';
import { localExpensePlace } from '../lib/placeNames';

interface Seg {
  text: string;
  hint?: string;
  /** Icono delante del texto. */
  icon?: IconName;
  emoji?: string | null;
}

/** Icono (si lo hay) y texto de un dato de la fila. */
function segContent(s: Seg) {
  if (!s.icon && !s.emoji) return s.text;
  return (
    <>
      <InlineIcon name={s.icon} emoji={s.emoji} size={12} />
      {s.text ? ` ${s.text}` : ''}
    </>
  );
}

/** Gastos con algún reembolso vinculado; se recalcula solo cuando cambian los datos. */
let refunded: { version: number; ids: Set<string> } | null = null;
function refundedIds(): Set<string> {
  const version = store.getVersion();
  if (refunded?.version !== version) {
    const ids = new Set<string>();
    for (const r of store.map('expenses').values()) if (r.refund_of && !r.deleted_at && r.amount < 0) ids.add(r.refund_of);
    refunded = { version, ids };
  }
  return refunded.ids;
}

/** Reembolso vinculado (cuenta en el gasto que devuelve) o gasto con reembolsos. */
function refundSegs(e: Expense): Seg[] {
  if (e.amount < 0 && e.refund_of) {
    const o = store.get('expenses', e.refund_of);
    if (!o || o.deleted_at) return [];
    const name = o.name || store.get('merchants', o.merchant_id)?.name || o.merchant_name || t('Gasto');
    return [
      {
        icon: 'undo',
        text: formatShortDay(localDay(o.spent_at)),
        hint: t('Devuelve «{name}» del {day}: no cuenta aquí, se descuenta de ese gasto.', { name, day: formatDay(localDay(o.spent_at)) }),
      },
    ];
  }
  if (e.amount > 0 && refundedIds().has(e.id))
    return [{ icon: 'undo', text: '', hint: t('Tiene reembolsos: cuenta solo lo que queda.') }];
  return [];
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
  const place = localExpensePlace(e, false);
  const n = spreadDays(e);
  // los datos que se muestran como íconos llevan una explicación al tocarlos
  const parts: Record<ListField, Seg | null> = {
    group: group ? { icon: 'users', text: group.name, hint: t('Compartido en el grupo «{name}»', { name: group.name }) } : null,
    paidBy: group ? { icon: 'card', text: payer, hint: e.paid_by === me ? t('Pagaste tú') : t('Pagó {who}', { who: payer }) } : null,
    myShare:
      myPart != null
        ? { icon: 'user', text: formatMoney(myPart, e.currency), hint: t('Tu parte: {x}', { x: formatMoney(myPart, e.currency) }) }
        : null,
    spread: n > 1 ? { icon: 'spread', text: String(n), hint: t('Repartido en {n}', { n: plural(n, 'día', 'días') }) } : null,
    noAverage: e.exclude_from_average ? { icon: 'noAverage', text: '', hint: t('No cuenta en el promedio diario') } : null,
    // la descripción del banco tal cual solo se ve en el detalle
    note: e.note && !isBankDescriptor(e) ? { text: e.note } : null,
    tags: e.tags?.length ? { text: formatTags(e.tags) } : null,
    place: place ? { text: `${flagFor(e.country_code, e.country)} ${place}` } : null,
    category: cat && categoryName(cat) !== title ? { emoji: cat.icon, text: categoryName(cat) } : null,
    merchant: mer && mer.name !== title ? { text: mer.name } : null,
    event: ev && !ev.deleted_at ? { emoji: ev.icon ?? '🧳', text: ev.name } : null,
    time: { text: localTime(e.spent_at) },
    currency: null,
  };
  const segs: Seg[] = [
    ...(e.pending ? [{ icon: 'pending' as const, text: t('En camino'), hint: t('El banco aún no lo ha confirmado: el importe puede cambiar o anularse.') }] : []),
    ...(showDate ? [{ text: formatShortDay(localDay(e.spent_at)) }] : []),
    ...fields.map((f) => parts[f]).filter((x): x is Seg => !!x),
    ...(e.receipt_id ? [{ icon: 'receipt' as const, text: '', hint: t('Con recibo') }] : []),
    ...(e.recurring_id ? [{ icon: 'repeat' as const, text: '', hint: t('Gasto recurrente') }] : []),
    ...refundSegs(e),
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
        paddingVertical: 12,
        gap: 12,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {selected != null ? (
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            borderWidth: 2,
            borderColor: selected ? colors.primary : colors.border,
            backgroundColor: selected ? colors.primary : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {selected ? <Icon name="check" size={20} color={onColor(colors.primary)} strokeWidth={2.5} /> : null}
        </View>
      ) : (
        <CategoryBadge emoji={cat?.icon} color={cat?.color} style={faded} />
      )}
      <View style={[{ flex: 1 }, faded]}>
        <Text style={{ fontSize: fs.md, color: colors.text, fontWeight: '600', fontStyle: e.pending ? 'italic' : 'normal' }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ fontSize: fs.sm, color: colors.muted, marginTop: 1 }} numberOfLines={2}>
          {segs.map((s, i) => (
            <Fragment key={i}>
              {i ? ' · ' : ''}
              {s.hint ? <HintText hint={s.hint}>{segContent(s)}</HintText> : segContent(s)}
            </Fragment>
          ))}
        </Text>
      </View>
      <View style={[{ alignItems: 'flex-end' }, faded]}>
        <Text style={[{ fontSize: fs.md, fontWeight: '600', fontStyle: e.pending ? 'italic' : 'normal', color: e.amount < 0 || income ? colors.ok : colors.text }, tabularNums]}>
          {income ? '+' : ''}
          {formatMoney(e.amount, e.currency)}
        </Text>
        {showConverted ? (
          <Text style={[{ fontSize: fs.xs, color: e.amount_base == null ? colors.warn : colors.muted }, tabularNums]}>
            {e.amount_base == null ? t('sin convertir') : `≈ ${formatMoney(e.amount_base, e.base_currency)}`}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
