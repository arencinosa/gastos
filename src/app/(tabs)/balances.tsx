import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../components/Text';
import { DateField } from '../../components/DateField';
import { Trends } from '../../components/Trends';
import { Donut, sliceColors, slicesOf } from '../../components/Analysis';
import { GoalsSummary } from '../../components/Goals';
import { BarRow, Card, Chip, ChipRow, colors, Label, Muted, Row, Screen, styles } from '../../components/ui';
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
import { excludedEventIds } from '../../lib/events';
import { daysBetween } from '../../lib/spread';
import { monthEndForecast, personalHistory } from '../../lib/projectionData';
import { store, useScreenStoreVersion } from '../../lib/db';
import { formatMoney, plural } from '../../lib/money';
import { categoryName, t } from '../../lib/i18n';
import { describeTrends, summarizeTrends } from '../../lib/trends';
import { fs } from '../../lib/theme';
import { Icon } from '../../components/Icon';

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
  const v = useScreenStoreVersion();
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
  const outside = events.filter((e) => e.exclude_from_global);
  const categories = store.all('categories').filter((c) => !c.archived).sort((a, b) => a.sort_order - b.sort_order);

  const { result, range } = useMemo(() => {
    // Con un evento elegido se muestran todos sus gastos, sin filtro de fechas,
    // para incluir reservas previas y pagos posteriores.
    const range = eventId ? {} : periodRange(period, from, to);
    const filter: BalanceFilter = { ...range, eventId, categoryId, scope, excludeEvents: excludedEventIds(store.all('events')) };
    const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
    return { result: computeBalance(store.all('expenses'), dim, lookups, filter, scopeValue(scope, myBase)), range };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, period, from, to, eventId, categoryId, dim, scopeKey]);

  // las tendencias miran todo el historial: no dependen del periodo ni de los filtros
  const trends = useMemo(() => {
    const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
    const summary = summarizeTrends(store.all('expenses'), lookups, { scope, amountOf: scopeValue(scope, myBase) });
    return describeTrends(summary, base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, scopeKey]);

  const max = Math.max(0, ...result.rows.map((r) => Math.abs(r.total)));
  // gráfico circular de las mismas filas; cada barra lleva el color de su porción
  const slices = slicesOf(result.rows, result.total, dim);
  const colorOf = sliceColors(slices);
  const openRow = (key: string, label: string) => {
    const range = eventId ? {} : periodRange(period, from, to);
    router.push({
      pathname: '/breakdown',
      params: {
        dim,
        key,
        label,
        ...(eventId ? { event: eventId } : {}),
        ...(categoryId ? { category: categoryId } : {}),
        ...(range.from ? { from: range.from } : {}),
        ...(range.to ? { to: range.to } : {}),
        scope: scopeKey,
      },
    });
  };
  // promedio por día del periodo (sin los gastos excluidos), contando hasta hoy
  const today = localDay(new Date());
  const rangeEnd = range.to && range.to < today ? range.to : today;
  const periodDays = range.from && range.from <= rangeEnd ? daysBetween(range.from, rangeEnd) : 0;
  const average = periodDays ? dailyAverage(result, periodDays) : null;

  return (
    <Screen>
      <ProjectionCard />
      <Pressable
        onPress={() => router.push('/reports')}
        accessibilityRole="button"
        style={({ pressed }) => [styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.7 : 1 }]}
      >
        <Icon name="calendar" size={20} color={colors.primary} />
        <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>{t('Informes mensuales')}</Text>
        <Text style={{ color: colors.primary }}>{t('Ver todos')} ›</Text>
      </Pressable>
      <Card>
        {groups.length ? (
          <>
            <Label>{t('Gastos')}</Label>
            <ChipRow>
              <Chip label={t('Míos')} selected={!scopeGroup} onPress={() => setScopeKey('me')} />
              {groups.map((g) => (
                <Chip key={g.id} label={g.name} icon="users" selected={scopeGroup?.id === g.id} onPress={() => setScopeKey(g.id)} />
              ))}
            </ChipRow>
            <Muted style={{ marginTop: -6, marginBottom: 10 }}>
              {scopeGroup
                ? t('Todos los gastos del grupo, en {cur}.', { cur: scopeGroup.base_currency })
                : t('Tus gastos personales y tu parte de los compartidos.')}
            </Muted>
          </>
        ) : null}
        <Label>{t('Periodo')}</Label>
        <ChipRow>
          {PERIODS.map((p) => (
            <Chip
              key={p.key}
              label={t(p.label)}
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
            <DateField label={t('Desde')} value={from} onChange={setFrom} max={to} />
            <DateField label={t('Hasta')} value={to} onChange={setTo} min={from} />
          </Row>
        ) : null}
        {events.length ? (
          <>
            <Label>{t('Evento')}</Label>
            <ChipRow>
              <Chip label={t('Todos')} selected={!eventId} onPress={() => setEventId(null)} />
              {events.slice(0, 10).map((e) => (
                <Chip key={e.id} label={e.name} selected={eventId === e.id} onPress={() => setEventId(e.id)} />
              ))}
            </ChipRow>
          </>
        ) : null}
        <Label>{t('Categoría')}</Label>
        <ChipRow>
          <Chip label={t('Todas')} selected={!categoryId} onPress={() => setCategoryId(null)} />
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={categoryName(c)} emoji={c.icon}
              color={c.color}
              selected={categoryId === c.id}
              onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
            />
          ))}
        </ChipRow>
      </Card>

      <Card>
        <Text style={{ fontSize: fs.title, fontWeight: '800', color: colors.text }}>{formatMoney(result.total, base)}</Text>
        <Muted>
          {plural(result.count, 'gasto', 'gastos')}
          {average != null ? ` · ${t('promedio {x} por día ({n})', { x: formatMoney(average, base), n: plural(periodDays, 'día', 'días') })}` : ''}
          {average != null && result.excluded ? `, ${t('sin {x} excluidos', { x: formatMoney(result.excluded, base) })}` : ''}
        </Muted>
        {result.income ? (
          <Text style={{ color: colors.ok, marginTop: 4 }}>{t('Ingresos: +{x} · balance {y}', { x: formatMoney(result.income, base), y: formatMoney(result.income - result.total, base) })}
          </Text>
        ) : null}
        {!eventId && outside.length ? (
          <Muted style={{ marginTop: 4 }}>
            {t('Sin contar {names}: no cuentan en los gastos globales.', { names: outside.map((e) => e.name).join(', ') })}
          </Muted>
        ) : null}
        {result.unconverted ? (
          <Text style={{ color: colors.warn, marginTop: 4 }}>
            {t('{n} en otra moneda aún sin tipo de cambio, fuera del total. Se convertirán al sincronizar con conexión.', { n: plural(result.unconverted, 'gasto', 'gastos') })}</Text>
        ) : null}
      </Card>

      <Label>{t('Agrupar por')}</Label>
      <ChipRow>
        {(eventId ? [...DIMENSIONS, 'event_phase' as Dimension] : DIMENSIONS).map((d) => (
          <Chip key={d} label={t(DIMENSION_LABELS[d])} selected={dim === d} onPress={() => setDim(d)} />
        ))}
      </ChipRow>

      <Card>
        {slices.length && result.total > 0 ? (
          <View style={{ alignItems: 'center', marginBottom: 16 }}>
            {/* «Otros» no tiene desglose propio: sus filas están en la lista de abajo */}
            <Donut slices={slices} total={result.total} currency={base} onSlice={(s) => !s.other && openRow(s.row.key, s.row.label)} />
          </View>
        ) : null}
        {result.rows.map((r) => (
          <BarRow
            key={r.key || '_none'}
            label={r.label} emoji={r.icon}
            value={formatMoney(r.total, base)}
            color={r.total > 0 ? colorOf(r.key) : r.color}
            fraction={max ? Math.abs(r.total) / max : 0}
            onPress={() => openRow(r.key, r.label)}
            sub={`${plural(r.count, 'gasto', 'gastos')} · ${result.total ? Math.round((r.total / result.total) * 100) : 0} %`}
          />
        ))}
        {!result.rows.length ? <Muted>{t('No hay gastos en este periodo.')}</Muted> : null}
      </Card>
      <Trends
        lines={trends}
        onOpen={(l) =>
          l.open &&
          router.push({ pathname: '/breakdown', params: { dim: l.open.dim, key: l.open.key, label: l.open.label, scope: scopeKey } })
        }
      />
      <CurrencyNote />
      {!scopeGroup ? <GoalsSummary /> : null}
    </Screen>
  );
}

/** Acceso a la proyección, con lo previsto al cerrar el mes. */
function ProjectionCard() {
  const v = useScreenStoreVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const forecast = useMemo(() => monthEndForecast(personalHistory().history), [v]);
  const base = store.settings.baseCurrency;
  return (
    <Pressable onPress={() => router.push('/projection')} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name="trendingUp" size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: colors.text }}>{t('Proyección')}</Text>
          <Muted>
            {forecast
              ? t('Unos {x} al cerrar el mes ({y} gastados)', { x: formatMoney(forecast.total, base), y: formatMoney(forecast.spent, base) })
              : t('Cuánto gastarás según tus patrones semanales, mensuales y anuales')}
          </Muted>
        </View>
        <Text style={{ color: colors.muted, fontSize: fs.xl }}>›</Text>
      </Card>
    </Pressable>
  );
}

function CurrencyNote() {
  const totals = totalsByCurrency(store.all('expenses'));
  const keys = Object.keys(totals);
  if (keys.length < 2) return null;
  return (
    <View style={{ marginTop: 4 }}>
      <Muted>{t('Los importes se muestran en {cur} con el tipo de cambio de la fecha de cada gasto.', { cur: store.settings.baseCurrency })}</Muted>
    </View>
  );
}
