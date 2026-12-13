import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { localTime } from '../lib/dates';
import { store } from '../lib/db';
import { formatMoney } from '../lib/money';
import type { Expense } from '../lib/types';
import { colors } from './ui';

export function ExpenseRow({ e, showEvent = true }: { e: Expense; showEvent?: boolean }) {
  const cat = store.get('categories', e.category_id);
  const mer = store.get('merchants', e.merchant_id);
  const ev = showEvent ? store.get('events', e.event_id) : undefined;
  const title = e.name || mer?.name || cat?.name || 'Gasto';
  const income = cat?.kind === 'income';
  const details = [
    localTime(e.spent_at),
    mer && mer.name !== title ? mer.name : null,
    cat && cat.name !== title ? cat.name : null,
    e.city,
    ev && !ev.deleted_at ? `${ev.icon ?? '🧳'} ${ev.name}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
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
        <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
          {details}
          {e.note ? ` · ${e.note}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: e.amount < 0 || income ? colors.ok : colors.text }}>
          {income ? '+' : ''}
          {formatMoney(e.amount, e.currency)}
        </Text>
        {e.currency !== e.base_currency ? (
          <Text style={{ fontSize: 12, color: e.amount_base == null ? colors.warn : colors.muted }}>
            {e.amount_base == null ? 'sin convertir' : `≈ ${formatMoney(e.amount_base, e.base_currency)}`}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
