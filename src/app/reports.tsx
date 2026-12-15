import { globalExpenses } from '../lib/events';
import { router } from 'expo-router';
import { Fragment } from 'react';
import { BarRow, Card, Muted, SectionTitle, Screen } from '../components/ui';
import { formatMonth, localMonth } from '../lib/dates';
import { store, useScreenStoreVersion } from '../lib/db';
import { lang, t } from '../lib/i18n';
import { formatMoney, plural } from '../lib/money';
import { reportHistory } from '../lib/monthlyReport';

/** Histórico de informes mensuales: todos los meses con gastos. */
export default function ReportsScreen() {
  useScreenStoreVersion();
  const base = store.settings.baseCurrency;
  const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
  const months = reportHistory(globalExpenses(store.all('expenses'), store.all('events')), lookups, { kind: 'me', userId: store.settings.userId }, base);
  const current = localMonth(new Date());
  const max = Math.max(0, ...months.map((m) => m.total));
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))];
  const pct = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n * 100)}${lang() === 'en' ? '%' : ' %'}`;

  return (
    <Screen>
      {!months.length ? (
        <Card>
          <Muted>{t('No hay gastos.')}</Muted>
        </Card>
      ) : (
        years.map((y) => {
          const list = months.filter((m) => m.month.startsWith(y));
          const total = list.reduce((s, m) => s + m.total, 0);
          return (
            <Fragment key={y}>
              <SectionTitle right={<Muted>{formatMoney(total, base)}</Muted>}>{y}</SectionTitle>
              <Card>
                {list.map((m) => (
                  <BarRow
                    key={m.month}
                    label={formatMonth(m.month).replace(/^./, (c) => c.toUpperCase()) + (m.month === current ? ` · ${t('en curso')}` : '')}
                    value={formatMoney(m.total, base)}
                    fraction={max > 0 ? m.total / max : 0}
                    sub={[
                      plural(m.count, 'gasto', 'gastos'),
                      m.change != null ? t('{p} frente al mes anterior', { p: pct(m.change) }) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onPress={() => router.push({ pathname: '/report', params: { month: m.month } })}
                  />
                ))}
              </Card>
            </Fragment>
          );
        })
      )}
      <Muted>{t('Tus gastos personales y tu parte de los compartidos. Se calcula en este dispositivo.')}</Muted>
    </Screen>
  );
}
