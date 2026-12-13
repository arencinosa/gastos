import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { DateField } from '../../components/DateField';
import { BarRow, Card, Chip, ChipRow, colors, Label, Muted, Row, Screen } from '../../components/ui';
import {
  computeBalance,
  dailyAverage,
  DIMENSION_LABELS,
  scopeValue,
  totalsByCurrency,
  type BalanceFilter,
  type Dimension,
  type Scope,
} from '../../lib/balances';
import { addDays, isValidDay, localDay } from '../../lib/dates';
import { daysBetween } from '../../lib/spread';
import { store, useStoreVersion } from '../../lib/db';
import { formatMoney, plural } from '../../lib/money';

type Period = 'month' | 'last_month' | 'last30' | 'year' | 'all' | 'custom';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'month', label: 'Este mes' },
  { key: 'last_month', label: 'Mes pasado' },
  { key: 'last30', label: '30 días' },
  { key: 'year', label: 'Este año' },
  { key: 'all', label: 'Todo' },
  { key: 'custom', label: 'Fechas…' },
];

const DIMENSIONS: Dimension[] = ['category', 'day', 'week', 'month', 'event', 'country', 'city', 'merchant'];

function periodRange(p: Period, from: string, to: string): Pick<BalanceFilter, 'from' | 'to'> {
  const now = new Date();
  const today = localDay(now);
  switch (p) {
    case 'month':
      return { from: today.slice(0, 8) + '01', to: today };
    case 'last_month': {
      const first = localDay(new Date(now.getFullYear(), now.getMonth() - 1, 1));
      const last = localDay(new Date(now.getFullYear(), now.getMonth(), 0));
      return { from: first, to: last };
    }
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'year':
      return { from: today.slice(0, 4) + '-01-01', to: today };
    case 'all':
      return {};
    case 'custom':
      return { from: isValidDay(from) ? from : undefined, to: isValidDay(to) ? to : undefined };
  }
}

export default function BalancesScreen() {
  const v = useStoreVersion();
  const [period, setPeriod] = useState<Period>('month');
  const [from, setFrom] = useState(addDays(localDay(new Date()), -29));
  const [to, setTo] = useState(localDay(new Date()));
  const [eventId, setEventId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [dim, setDim] = useState<Dimension>('category');
  const [scopeKey, setScopeKey] = useState<string>('me');
  const groups = store.settings.groups ?? [];
  const scopeGroup = groups.find((g) => g.id === scopeKey);
  const scope: Scope = scopeGroup
    ? { kind: 'group', groupId: scopeGroup.id, currency: scopeGroup.base_currency }
    : { kind: 'me', userId: store.settings.userId };
  const myBase = store.settings.baseCurrency;
  const base = scopeGroup ? scopeGroup.base_currency : myBase;

  const events = store.all('events').sort((a, b) => b.start_date.localeCompare(a.start_date));
  const categories = store.all('categories').filter((c) => !c.archived).sort((a, b) => a.sort_order - b.sort_order);

  const { result, range } = useMemo(() => {
    // Con un evento elegido se muestran todos sus gastos, sin filtro de fechas,
    // para incluir reservas previas y pagos posteriores.
    const range = eventId ? {} : periodRange(period, from, to);
    const filter: BalanceFilter = { ...range, eventId, categoryId, scope };
    const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
    return { result: computeBalance(store.all('expenses'), dim, lookups, filter, scopeValue(scope, myBase)), range };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, period, from, to, eventId, categoryId, dim, scopeKey]);

  const max = Math.max(0, ...result.rows.map((r) => Math.abs(r.total)));
  // promedio por día del periodo (sin los gastos excluidos), contando hasta hoy
  const today = localDay(new Date());
  const rangeEnd = range.to && range.to < today ? range.to : today;
  const periodDays = range.from && range.from <= rangeEnd ? daysBetween(range.from, rangeEnd) : 0;
  const average = periodDays ? dailyAverage(result, periodDays) : null;

  return (
    <Screen>
      <Card>
        {groups.length ? (
          <>
            <Label>Gastos</Label>
            <ChipRow>
              <Chip label="Míos" selected={!scopeGroup} onPress={() => setScopeKey('me')} />
              {groups.map((g) => (
                <Chip key={g.id} label={`👥 ${g.name}`} selected={scopeGroup?.id === g.id} onPress={() => setScopeKey(g.id)} />
              ))}
            </ChipRow>
            <Muted style={{ marginTop: -6, marginBottom: 10 }}>
              {scopeGroup
                ? `Todos los gastos del grupo, en ${scopeGroup.base_currency}.`
                : 'Tus gastos personales y tu parte de los compartidos.'}
            </Muted>
          </>
        ) : null}
        <Label>Periodo</Label>
        <ChipRow>
          {PERIODS.map((p) => (
            <Chip
              key={p.key}
              label={p.label}
              selected={!eventId && period === p.key}
              onPress={() => {
                setEventId(null);
                setPeriod(p.key);
              }}
            />
          ))}
        </ChipRow>
        {period === 'custom' && !eventId ? (
          <Row style={{ marginBottom: 12, alignItems: 'flex-start' }}>
            <DateField label="Desde" value={from} onChange={setFrom} max={to} />
            <DateField label="Hasta" value={to} onChange={setTo} min={from} />
          </Row>
        ) : null}
        {events.length ? (
          <>
            <Label>Evento</Label>
            <ChipRow>
              <Chip label="Todos" selected={!eventId} onPress={() => setEventId(null)} />
              {events.slice(0, 10).map((e) => (
                <Chip key={e.id} label={e.name} selected={eventId === e.id} onPress={() => setEventId(e.id)} />
              ))}
            </ChipRow>
          </>
        ) : null}
        <Label>Categoría</Label>
        <ChipRow>
          <Chip label="Todas" selected={!categoryId} onPress={() => setCategoryId(null)} />
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={`${c.icon ?? ''} ${c.name}`.trim()}
              color={c.color}
              selected={categoryId === c.id}
              onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
            />
          ))}
        </ChipRow>
      </Card>

      <Card>
        <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text }}>{formatMoney(result.total, base)}</Text>
        <Muted>
          {plural(result.count, 'gasto', 'gastos')}
          {average != null ? ` · promedio ${formatMoney(average, base)} por día (${plural(periodDays, 'día', 'días')})` : ''}
          {average != null && result.excluded ? `, sin ${formatMoney(result.excluded, base)} excluidos` : ''}
        </Muted>
        {result.income ? (
          <Text style={{ color: colors.ok, marginTop: 4 }}>
            Ingresos: +{formatMoney(result.income, base)} · balance {formatMoney(result.income - result.total, base)}
          </Text>
        ) : null}
        {result.unconverted ? (
          <Text style={{ color: colors.warn, marginTop: 4 }}>
            {plural(result.unconverted, 'gasto', 'gastos')} en otra moneda aún sin tipo de cambio, fuera del total. Se convertirán al
            sincronizar con conexión.
          </Text>
        ) : null}
      </Card>

      <Label>Agrupar por</Label>
      <ChipRow>
        {(eventId ? [...DIMENSIONS, 'event_phase' as Dimension] : DIMENSIONS).map((d) => (
          <Chip key={d} label={DIMENSION_LABELS[d]} selected={dim === d} onPress={() => setDim(d)} />
        ))}
      </ChipRow>

      <Card>
        {result.rows.map((r) => (
          <BarRow
            key={r.key || '_none'}
            label={`${r.icon ? r.icon + ' ' : ''}${r.label}`}
            value={formatMoney(r.total, base)}
            color={r.color}
            fraction={max ? Math.abs(r.total) / max : 0}
            onPress={() => {
              const range = eventId ? {} : periodRange(period, from, to);
              router.push({
                pathname: '/breakdown',
                params: {
                  dim,
                  key: r.key,
                  label: r.label,
                  ...(eventId ? { event: eventId } : {}),
                  ...(categoryId ? { category: categoryId } : {}),
                  ...(range.from ? { from: range.from } : {}),
                  ...(range.to ? { to: range.to } : {}),
                  scope: scopeKey,
                },
              });
            }}
            sub={`${plural(r.count, 'gasto', 'gastos')} · ${result.total ? Math.round((r.total / result.total) * 100) : 0} %`}
          />
        ))}
        {!result.rows.length ? <Muted>No hay gastos en este periodo.</Muted> : null}
      </Card>
      <CurrencyNote />
    </Screen>
  );
}

function CurrencyNote() {
  const totals = totalsByCurrency(store.all('expenses'));
  const keys = Object.keys(totals);
  if (keys.length < 2) return null;
  return (
    <View style={{ marginTop: 4 }}>
      <Muted>
        Los importes se muestran en {store.settings.baseCurrency} con el tipo de cambio de la fecha de cada gasto.
      </Muted>
    </View>
  );
}
