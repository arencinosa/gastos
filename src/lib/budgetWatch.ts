import { router } from 'expo-router';
import { useEffect } from 'react';
import { alertLevels, budgetStatus, categoryAlerts, categoryBudgets, mergeSent, newAlerts, sentKeys, type BudgetAlert, type BudgetStatus, type CategoryBudgetStatus } from './budget';
import { addDays, localDay, localMonth } from './dates';
import { store } from './db';
import { eventAmount, eventCurrency, globalExpenses } from './events';
import { categoryName, t } from './i18n';
import { formatMoney } from './money';
import { notify, onNotificationOpen } from './notify';
import { hasBackend } from './supabase';
import { myShareIn } from './splits';
import type { TripEvent } from './types';

export interface InAppAlert {
  title: string;
  body: string;
  onPress?: () => void;
}

let inAppListener: ((a: InAppAlert) => void) | null = null;
const queued: InAppAlert[] = [];

/** Aviso dentro de la app, para cuando no hay permiso de notificaciones. */
export function showInAppAlert(a: InAppAlert): void {
  if (inAppListener) inAppListener(a);
  else queued.push(a);
}

/** Registra quién muestra los avisos dentro de la app (AlertHost). */
export function setInAppAlertListener(fn: ((a: InAppAlert) => void) | null): void {
  inAppListener = fn;
  if (fn) while (queued.length) fn(queued.shift()!);
}

/** Estado del límite de un evento con los datos locales. */
export function eventBudgetStatus(ev: TripEvent): BudgetStatus | null {
  return budgetStatus(
    ev,
    store.all('expenses').filter((e) => e.event_id === ev.id),
    (e) => eventAmount(e, ev),
    (e) => store.get('categories', e.category_id)?.kind === 'income',
  );
}

/**
 * Presupuestos del mes (YYYY-MM) o del año (YYYY) con los datos locales: el
 * total y los de cada categoría, con tu parte, en tu moneda principal.
 */
export function periodBudgets(period: string): CategoryBudgetStatus[] {
  const { userId, baseCurrency, totalBudget } = store.settings;
  // los gastos de eventos fuera de los gastos globales no cuentan en los presupuestos
  const expenses = globalExpenses(store.all('expenses'), store.all('events'));
  return categoryBudgets(store.all('categories'), expenses, period, (e) => myShareIn(e, userId, baseCurrency), totalBudget);
}

/** Presupuestos del mes en curso (o del dado). */
export const monthCategoryBudgets = (month = localMonth(new Date())): CategoryBudgetStatus[] => periodBudgets(month);

/** Presupuestos del año en curso (o del dado). */
export const yearCategoryBudgets = (year = localMonth(new Date()).slice(0, 4)): CategoryBudgetStatus[] => periodBudgets(year);

/** Primer y último día de un mes (YYYY-MM) o de un año (YYYY). */
export function periodRange(period: string): { from: string; to: string } {
  if (period.length === 4) return { from: `${period}-01-01`, to: `${period}-12-31` };
  const from = `${period}-01`;
  const next = addDays(`${period}-28`, 4).slice(0, 7);
  return { from, to: addDays(`${next}-01`, -1) };
}

/** Abre lo que motivó el aviso: el evento, o los gastos de la categoría (o todos) en el periodo. */
export function openAlert(a: Pick<BudgetAlert, 'eventId' | 'categoryId' | 'period'>): void {
  if (a.eventId) router.push(`/event/${a.eventId}`);
  else if (a.categoryId) {
    const c = store.get('categories', a.categoryId);
    const period = a.period ?? localMonth(new Date());
    router.push({
      pathname: '/breakdown',
      params: { dim: 'category', key: a.categoryId, label: c ? categoryName(c) : '', ...periodRange(period), scope: 'me' },
    });
  } else if (a.period) router.push({ pathname: '/breakdown', params: { label: t('Todos los gastos'), ...periodRange(a.period), scope: 'me' } });
}

let running = false;

/** Revisa los límites y avisa de los que se han alcanzado desde la última vez. */
export async function checkBudgets(): Promise<void> {
  if (running || store.settings.budgetAlerts === false) return;
  // con cuenta, se espera a saber qué avisos se mostraron ya (en este u otro dispositivo)
  const { userId, alertsReadyFor } = store.settings;
  if (hasBackend && userId && alertsReadyFor !== userId) return;
  running = true;
  try {
    const today = localDay(new Date());
    const sent = store.settings.budgetAlertsShown ?? {};
    const base = store.settings.baseCurrency;
    const levels = alertLevels(store.settings.budgetAlertLevels);
    const fmt = (ev: TripEvent) => (n: number) => formatMoney(n, eventCurrency(ev, base));
    const alerts = [
      ...newAlerts(store.all('events'), eventBudgetStatus, sent, today, fmt, levels),
      ...categoryAlerts(periodBudgets(today.slice(0, 7)), sent, (n) => formatMoney(n, base), categoryName, levels),
      ...categoryAlerts(periodBudgets(today.slice(0, 4)), sent, (n) => formatMoney(n, base), categoryName, levels),
    ];
    if (!alerts.length) return;
    // se guardan como mostrados antes de avisar: si la app se cierra a medias
    // (p. ej. con la petición de permiso abierta) no se repiten al volver.
    const next: Record<string, string> = {};
    for (const a of alerts) for (const k of sentKeys(a, levels)) next[k] = today;
    store.setSettings({ budgetAlertsShown: mergeSent(store.settings.budgetAlertsShown ?? {}, next, today) });
    await store.flush();
    for (const a of alerts) {
      const open = () => openAlert(a);
      const data: Record<string, string> = { key: a.key };
      if (a.eventId) data.eventId = a.eventId;
      if (a.categoryId) data.categoryId = a.categoryId;
      if (a.period) data.period = a.period;
      // sin permiso (o si falla), el aviso se muestra dentro de la app
      const shown = await notify(a.title, a.body, data, open);
      if (!shown) showInAppAlert({ title: a.title, body: a.body, onPress: open });
    }
  } finally {
    running = false;
  }
}

/** Vigila los cambios (propios o sincronizados) y avisa al alcanzar un límite. */
export function useBudgetWatch(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void checkBudgets().catch(() => undefined), 800);
    };
    schedule();
    const unsub = store.subscribe(schedule);
    const unsubOpen = onNotificationOpen((data) => {
      const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
      openAlert({ eventId: str(data.eventId), categoryId: str(data.categoryId), period: str(data.period) });
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
      unsubOpen();
    };
  }, []);
}
