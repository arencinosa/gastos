import { Stack, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { ExpenseRow } from '../components/ExpenseRow';
import { Card, colors, Muted, Screen } from '../components/ui';
import { dimensionKey, filterExpenses, isIncome, type Dimension } from '../lib/balances';
import { formatDay } from '../lib/dates';
import { expandSpread, mergeParts } from '../lib/spread';
import { store, useStoreVersion } from '../lib/db';
import { eventAmount, eventCurrency } from '../lib/events';
import { formatMoney, plural, round2 } from '../lib/money';

/**
 * Desglose de una fila de un resumen: los gastos que la forman.
 * Parámetros: dim y key (la fila), y los filtros del resumen (event, from, to, category).
 */
export default function BreakdownScreen() {
  useStoreVersion();
  const p = useLocalSearchParams<{
    dim: Dimension;
    key: string;
    label?: string;
    event?: string;
    from?: string;
    to?: string;
    category?: string;
  }>();
  const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
  const ev = p.event && p.event !== 'none' ? store.get('events', p.event) : undefined;
  const cur = ev ? eventCurrency(ev, store.settings.baseCurrency) : store.settings.baseCurrency;
  const value = (e: Parameters<typeof eventAmount>[0]) => (ev ? eventAmount(e, ev) : e.amount_base);

  // los repartidos aportan solo las partes que caen en esta fila
  const list = mergeParts(filterExpenses(expandSpread(store.all('expenses')), {
    eventId: p.event || null,
    from: p.from || undefined,
    to: p.to || undefined,
    categoryId: p.category || null,
  })
    .filter((e) => (p.category ? true : !isIncome(e, lookups)))
    .filter((e) => dimensionKey(e, p.dim, lookups).key === (p.key ?? '')))
    .sort((a, b) => b.spent_at.localeCompare(a.spent_at));
  const total = round2(list.reduce((s, e) => s + (value(e) ?? 0), 0));
  const context = [
    ev ? `${ev.icon ? ev.icon + ' ' : ''}${ev.name}` : null,
    p.from && p.to ? `${formatDay(p.from)} – ${formatDay(p.to)}` : null,
    p.category ? store.get('categories', p.category)?.name : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Screen>
      <Stack.Screen options={{ title: p.label || 'Desglose' }} />
      <Card>
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{formatMoney(total, cur)}</Text>
        <Muted>
          {plural(list.length, 'gasto', 'gastos')}
          {context ? ` · ${context}` : ''}
        </Muted>
      </Card>
      <Card>
        {list.map((e) => (
          <ExpenseRow key={e.id} e={e} showEvent={!ev} />
        ))}
        {!list.length ? <Muted>No hay gastos.</Muted> : null}
      </Card>
    </Screen>
  );
}
