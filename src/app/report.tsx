import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { Analysis, StatTile } from '../components/Analysis';
import { ExpenseRow } from '../components/ExpenseRow';
import { Button, Card, colors, Muted, Row, Screen, SectionTitle } from '../components/ui';
import { scopeValue, type Scope } from '../lib/balances';
import { formatMonth, localMonth } from '../lib/dates';
import { store, useStoreVersion } from '../lib/db';
import { lang, t } from '../lib/i18n';
import { formatMoney, plural } from '../lib/money';
import { shiftMonth } from '../lib/monthlyReport';
import { myMonthlyReport } from '../lib/reportWatch';

/** Informe de un mes (por defecto, el anterior): tus gastos y tu parte de los compartidos. */
export default function ReportScreen() {
  useStoreVersion();
  const p = useLocalSearchParams<{ month?: string }>();
  const current = localMonth(new Date());
  const month = p.month && /^\d{4}-\d{2}$/.test(p.month) ? p.month : shiftMonth(current, -1);
  const base = store.settings.baseCurrency;
  const r = myMonthlyReport(month);
  const scope: Scope = { kind: 'me', userId: store.settings.userId };
  const go = (n: number) => router.setParams({ month: shiftMonth(month, n) });
  const pct = r.change == null ? null : Math.round(r.change * 100);

  return (
    <Screen>
      <Stack.Screen options={{ title: t('Informe de {month}', { month: formatMonth(month) }) }} />
      <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <Button small kind="secondary" title="‹" accessibilityLabel={t('Mes anterior')} onPress={() => go(-1)} />
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, textTransform: 'capitalize' }}>{formatMonth(month)}</Text>
        <Button small kind="secondary" title="›" accessibilityLabel={t('Mes siguiente')} disabled={month >= current} onPress={() => go(1)} />
      </Row>

      {!r.count ? (
        <Card>
          <Muted>{t('No hay gastos en {month}.', { month: formatMonth(month) })}</Muted>
        </Card>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
            <StatTile label={t('Gastado')} value={formatMoney(r.total, base)} sub={plural(r.count, 'gasto', 'gastos')} />
            <StatTile
              label={t('Promedio diario')}
              value={formatMoney(r.dailyAvg, base)}
              sub={month === current ? t('{n} días hasta hoy', { n: r.days }) : t('{n} días', { n: r.days })}
            />
            <StatTile
              label={t('Frente al mes anterior')}
              value={pct == null ? '—' : `${pct > 0 ? '+' : ''}${pct}${lang() === 'en' ? '%' : ' %'}`}
              sub={r.prevTotal == null ? t('Sin gastos el mes anterior') : formatMoney(r.prevTotal, base)}
            />
            {r.income > 0 ? <StatTile label={t('Ingresos')} value={formatMoney(r.income, base)} /> : null}
          </View>

          <Card>
            <Analysis
              expenses={store.all('expenses')}
              lookups={{ categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') }}
              currency={base}
              filter={{ from: r.from, to: r.to, scope }}
              valueOf={scopeValue(scope, base)}
              options={[
                { dim: 'category', label: t('Categoría') },
                { dim: 'merchant', label: t('Comercio') },
                { dim: 'event', label: t('Evento') },
                { dim: 'week', label: t('Semana') },
                { dim: 'country', label: t('País') },
              ]}
              onOpen={(dim, key, label) =>
                router.push({ pathname: '/breakdown', params: { dim, key, label, from: r.from, to: r.to, scope: 'me' } })
              }
            />
          </Card>

          {r.biggest ? (
            <Card>
              <SectionTitle>{t('Gasto más grande')}</SectionTitle>
              <ExpenseRow e={r.biggest.expense} showDate showEvent />
            </Card>
          ) : null}

          {r.unconverted ? (
            <Muted style={{ marginBottom: 12 }}>
              {t('{n} gastos sin tipo de cambio no están en el total.', { n: r.unconverted })}
            </Muted>
          ) : null}
        </>
      )}

      <Muted>{t('Tus gastos personales y tu parte de los compartidos. Se calcula en este dispositivo.')}</Muted>
    </Screen>
  );
}
