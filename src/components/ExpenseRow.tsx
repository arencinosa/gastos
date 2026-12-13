import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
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

export function ExpenseRow({ e, showEvent = true }: { e: Expense; showEvent?: boolean }) {
  const known = store.get('categories', e.category_id);
  // gasto de otro miembro del grupo: su categoría solo está copiada en el gasto
  const cat = known ?? (e.category_snapshot ? { ...e.category_snapshot, kind: undefined } : undefined);
  const mer = store.get('merchants', e.merchant_id) ?? (e.merchant_name ? { name: e.merchant_name } : undefined);
  const group = store.group(e.group_id);
  const me = store.settings.userId;
  const myPart = group ? myShareIn(e, me, e.currency) : null;
  const shared = group
    ? `👥 ${group.name} · ${t('pagó {who}', { who: e.paid_by === me ? t('tú') : memberName(group, e.paid_by, me) })}${
        myPart != null ? ` · ${t('tu parte {x}', { x: formatMoney(myPart, e.currency) })}` : ''
      }`
    : null;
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
  const flags = [n > 1 ? `↔ ${plural(n, 'día', 'días')}` : null, e.exclude_from_average ? t('fuera del promedio') : null];
  const details = [shared, ...flags, ...fields.map((f) => parts[f])]
    .filter(Boolean)
    .join(' · ');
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
          {details}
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
