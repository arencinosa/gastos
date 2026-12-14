import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { showInAppAlert } from './budgetWatch';
import { formatMonth, localDay } from './dates';
import { store } from './db';
import { t } from './i18n';
import { formatMoney } from './money';
import { buildMonthlyReport, dueReportMonth, monthHasExpenses, type MonthlyReport } from './monthlyReport';
import { notify, onNotificationOpen } from './notify';
import { hasBackend } from './supabase';

const openReport = (month: string) => router.push({ pathname: '/report', params: { month } });

/** Informe del mes con tus gastos personales y tu parte de los compartidos. */
export function myMonthlyReport(month: string): MonthlyReport {
  const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
  return buildMonthlyReport(store.all('expenses'), lookups, month, { kind: 'me', userId: store.settings.userId }, store.settings.baseCurrency);
}

/** Texto del aviso: total, comparación con el mes anterior y la categoría principal. */
export function reportSummary(r: MonthlyReport, base: string): { title: string; body: string } {
  const parts = [t('Gastaste {x}', { x: formatMoney(r.total, base) })];
  if (r.change != null) {
    const pct = Math.round(Math.abs(r.change) * 100);
    parts.push(
      pct === 0
        ? t('casi igual que el mes anterior')
        : r.change > 0
          ? t('{p} % más que el mes anterior', { p: pct })
          : t('{p} % menos que el mes anterior', { p: pct }),
    );
  }
  const top = r.categories[0];
  let body = parts.join(', ') + '.';
  if (top && r.total > 0) {
    const share = Math.round((top.total / r.total) * 100);
    body += ' ' + t('Lo principal: {c} ({p} %).', { c: top.label, p: share });
  }
  return { title: t('Tu informe de {month}', { month: formatMonth(r.month) }), body };
}

let running = false;

/** Ofrece el informe del mes anterior la primera vez que se abre la app en el mes nuevo. */
export async function checkMonthlyReport(now = new Date()): Promise<void> {
  if (running || store.settings.monthlyReport === false) return;
  // con cuenta, se espera a tener los datos y a saber si otro dispositivo ya lo mostró
  const { userId, alertsReadyFor } = store.settings;
  if (hasBackend && userId && alertsReadyFor !== userId) return;
  running = true;
  try {
    const today = localDay(now);
    const month = dueReportMonth(today, store.settings.monthlyReportShown, (m) => monthHasExpenses(store.all('expenses'), m));
    if (!month) return;
    const report = myMonthlyReport(month);
    // p. ej. solo gastos de grupo en los que no participas
    if (!report.count) return;
    // se guarda como mostrado antes de avisar, como los avisos de límites
    store.setSettings({ monthlyReportShown: month });
    await store.flush();
    const { title, body } = reportSummary(report, store.settings.baseCurrency);
    const open = () => openReport(month);
    const shown = await notify(title, body, { key: `report:${month}`, reportMonth: month }, open, 'reports');
    if (!shown) showInAppAlert({ title, body, onPress: open });
  } finally {
    running = false;
  }
}

/** Revisa al abrir la app, al volver a ella y tras cada cambio (p. ej. al terminar de sincronizar). */
export function useMonthlyReport(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void checkMonthlyReport().catch(() => undefined), 1500);
    };
    schedule();
    const unsub = store.subscribe(schedule);
    const app = AppState.addEventListener('change', (s) => s === 'active' && schedule());
    const unsubOpen = onNotificationOpen((data) => {
      if (typeof data.reportMonth === 'string') openReport(data.reportMonth);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
      app.remove();
      unsubOpen();
    };
  }, []);
}
