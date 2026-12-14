import { router } from 'expo-router';
import { useEffect } from 'react';
import { showInAppAlert } from './budgetWatch';
import { store } from './db';
import { groupExpenseAlerts } from './groupAlerts';
import { notify, onNotificationOpen, requestNotifyPermission } from './notify';
import type { Expense } from './types';

const open = (data: Record<string, unknown>) => {
  if (typeof data.expenseId === 'string' && data.expenseId) router.push(`/expense/${data.expenseId}`);
  else if (typeof data.groupId === 'string' && data.groupId) router.push(`/group/${data.groupId}`);
};

/** Avisa de los gastos que otros miembros acaban de añadir en tus grupos. */
export async function notifyGroupExpenses(fresh: Expense[], knownGroupIds: string[]): Promise<void> {
  if (!fresh.length || store.settings.groupAlerts === false) return;
  const alerts = groupExpenseAlerts(fresh, {
    me: store.settings.userId,
    groups: store.settings.groups ?? [],
    knownGroupIds,
    now: new Date(),
  });
  if (!alerts.length) return;
  await requestNotifyPermission();
  for (const a of alerts) {
    const data = { key: a.key, groupId: a.groupId, expenseId: a.expenseId ?? '' };
    // sin permiso (o si falla), el aviso se muestra dentro de la app, como los de límites
    const shown = await notify(a.title, a.body, data, () => open(data), 'groups');
    if (!shown) showInAppAlert({ title: a.title, body: a.body, onPress: () => open(data) });
  }
}

/** Al tocar un aviso de grupo en el móvil, abre el gasto (o el grupo). */
export function useGroupAlertOpen(): void {
  useEffect(() => onNotificationOpen((data) => (typeof data.groupId === 'string' ? open(data) : undefined)), []);
}
