import { Stack, useLocalSearchParams } from 'expo-router';
import { Text } from '../components/Text';
import { ExpenseSections } from '../components/ExpenseSections';
import { Card, colors, Muted, Screen } from '../components/ui';
import { cityGroups, dimensionKey, filterExpenses, isIncome, scopeValue, type Dimension, type Scope } from '../lib/balances';
import { formatDay } from '../lib/dates';
import { expandSpread, mergeParts } from '../lib/spread';
import { store, useScreenStoreVersion } from '../lib/db';
import { eventAmount, eventCurrency, excludedEventIds } from '../lib/events';
import { formatMoney, plural, round2 } from '../lib/money';
import { categoryName, t } from '../lib/i18n';
import { fs } from '../lib/theme';

/**
 * Desglose de una fila de un resumen: los gastos que la forman.
 * Parámetros: dim y key (la fila), y los filtros del resumen (event, from, to, category).
 */
export default function BreakdownScreen() {
  useScreenStoreVersion();
  const p = useLocalSearchParams<{
    /** Sin dim, todos los gastos (sin ingresos) de los filtros. */
    dim?: Dimension;
    key: string;
    label?: string;
    event?: string;
    from?: string;
    to?: string;
    category?: string;
    /** 'me' (por defecto) o el id de un grupo. */
    scope?: string;
  }>();
  const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events'), cities: cityGroups(store.all('expenses'), store.all('events')) };
  const ev = p.event && p.event !== 'none' ? store.get('events', p.event) : undefined;
  const group = p.scope && p.scope !== 'me' ? store.group(p.scope) : undefined;
  const scope: Scope | undefined = group
    ? { kind: 'group', groupId: group.id, currency: group.base_currency }
    : p.scope === 'me'
      ? { kind: 'me', userId: store.settings.userId }
      : undefined;
  const cur = group ? group.base_currency : ev ? eventCurrency(ev, store.settings.baseCurrency) : store.settings.baseCurrency;
  const value = (e: Parameters<typeof eventAmount>[0]) =>
    scope ? scopeValue(scope, store.settings.baseCurrency)(e) : ev ? eventAmount(e, ev) : e.amount_base;

  // los repartidos aportan solo las partes que caen en esta fila
  const list = mergeParts(filterExpenses(expandSpread(store.all('expenses')), {
    eventId: p.event || null,
    from: p.from || undefined,
    to: p.to || undefined,
    categoryId: p.category || null,
    scope,
    excludeEvents: excludedEventIds(store.all('events')),
  })
    .filter((e) => (p.category ? true : !isIncome(e, lookups)))
    .filter((e) => !p.dim || dimensionKey(e, p.dim, lookups).key === (p.key ?? '')))
    .sort((a, b) => b.spent_at.localeCompare(a.spent_at));
  const total = round2(list.reduce((s, e) => s + (value(e) ?? 0), 0));
  const context = [
    ev ? ev.name : null,
    p.from && p.to ? `${formatDay(p.from)} – ${formatDay(p.to)}` : null,
    p.category ? (store.get('categories', p.category) ? categoryName(store.get('categories', p.category)!) : null) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Screen>
      <Stack.Screen options={{ title: p.label || t('Desglose') }} />
      <Card>
        <Text style={{ fontSize: fs.xxl, fontWeight: '800', color: colors.text }}>{formatMoney(total, cur)}</Text>
        <Muted>
          {plural(list.length, 'gasto', 'gastos')}
          {context ? ` · ${context}` : ''}
        </Muted>
      </Card>
      <Card>
        <ExpenseSections
          expenses={list}
          sorts={ev ? ['date', 'category', 'amount'] : ['date', 'category', 'event', 'amount']}
          value={(e) => value(e) ?? 0}
          currency={cur}
          showEvent={!ev}
        />
        {!list.length ? <Muted>{t('No hay gastos.')}</Muted> : null}
      </Card>
    </Screen>
  );
}
