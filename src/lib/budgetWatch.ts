import { router } from 'expo-router';
import { useEffect } from 'react';
import { alertLevels, budgetStatus, mergeSent, newAlerts, sentKeys, type BudgetStatus } from './budget';
import { localDay } from './dates';
import { store } from './db';
import { eventAmount, eventCurrency } from './events';
import { formatMoney } from './money';
import { notify, onNotificationOpen } from './notify';
import { hasBackend } from './supabase';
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
    const alerts = newAlerts(store.all('events'), eventBudgetStatus, sent, today, fmt, levels);
    if (!alerts.length) return;
    // se guardan como mostrados antes de avisar: si la app se cierra a medias
    // (p. ej. con la petición de permiso abierta) no se repiten al volver.
    const next: Record<string, string> = {};
    for (const a of alerts) for (const k of sentKeys(a, levels)) next[k] = today;
    store.setSettings({ budgetAlertsShown: mergeSent(store.settings.budgetAlertsShown ?? {}, next, today) });
    await store.flush();
    for (const a of alerts) {
      const open = () => router.push(`/event/${a.eventId}`);
      // sin permiso (o si falla), el aviso se muestra dentro de la app
      const shown = await notify(a.title, a.body, { key: a.key, eventId: a.eventId }, open);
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
      if (typeof data.eventId === 'string') router.push(`/event/${data.eventId}`);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
      unsubOpen();
    };
  }, []);
}
