import type { LocalStore } from './store';
import type { Expense } from './types';

/** Días que un gasto borrado se puede recuperar desde la papelera. */
export const TRASH_DAYS = 30;

const DAY = 86_400_000;

/** Borra del almacenamiento el recibo de un gasto (Supabase Storage y copia local). */
export type ReceiptDeleter = (receiptId: string, ownerId: string, groupId: string | null) => Promise<void>;

const inTrash = (e: Expense) => !!e.deleted_at && !e.purged_at;

/** Gastos borrados que aún se pueden recuperar, del más reciente al más antiguo. */
export function trashItems(store: LocalStore, now: Date = new Date()): Expense[] {
  const limit = now.getTime() - TRASH_DAYS * DAY;
  return store
    .all('expenses', true)
    .filter((e) => inTrash(e) && Date.parse(e.deleted_at!) > limit)
    .sort((a, b) => b.deleted_at!.localeCompare(a.deleted_at!));
}

/** Días que le quedan a un gasto en la papelera antes de borrarse para siempre (mínimo 1). */
export function daysLeft(e: Expense, now: Date = new Date()): number {
  const end = Date.parse(e.deleted_at!) + TRASH_DAYS * DAY;
  return Math.max(1, Math.ceil((end - now.getTime()) / DAY));
}

/** Lleva un gasto a la papelera. El recibo se conserva hasta borrarlo para siempre. */
export function trashExpense(store: LocalStore, id: string): void {
  store.remove('expenses', id);
}

/** Lleva varios gastos a la vez a la papelera. Devuelve los que de verdad se movieron (para poder deshacerlo). */
export function trashExpenses(store: LocalStore, ids: Iterable<string>): string[] {
  const moved: string[] = [];
  for (const id of ids) {
    const e = store.get('expenses', id);
    if (!e || e.deleted_at) continue;
    trashExpense(store, id);
    moved.push(id);
  }
  return moved;
}

/** Recupera un gasto de la papelera tal como estaba. */
export function restoreExpense(store: LocalStore, id: string): boolean {
  const e = store.get('expenses', id);
  if (!e || !inTrash(e)) return false;
  store.update('expenses', id, { deleted_at: null });
  return true;
}

/** Borra para siempre: deja el gasto marcado (para que los demás dispositivos lo sepan) y elimina su recibo. */
export async function purgeExpense(
  store: LocalStore,
  id: string,
  deleteReceipt: ReceiptDeleter,
  now: Date = new Date(),
): Promise<void> {
  const e = store.get('expenses', id);
  if (!e || !e.deleted_at || e.purged_at) return;
  store.update('expenses', id, {
    purged_at: now.toISOString(),
    receipt_id: null,
    receipt_mime: null,
  });
  if (e.receipt_id && e.owner_id) await deleteReceipt(e.receipt_id, e.owner_id, e.group_id).catch(() => undefined);
}

/** Vacía la papelera entera. Devuelve cuántos gastos se borraron. */
export async function emptyTrash(store: LocalStore, deleteReceipt: ReceiptDeleter, now: Date = new Date()): Promise<number> {
  const items = trashItems(store, now);
  for (const e of items) await purgeExpense(store, e.id, deleteReceipt, now);
  return items.length;
}

/**
 * Borra para siempre lo que lleva más de TRASH_DAYS días en la papelera.
 * Solo toca los que aún tienen recibo: los demás ya no ocupan nada y basta
 * con que dejen de mostrarse.
 */
export async function expireTrash(store: LocalStore, deleteReceipt: ReceiptDeleter, now: Date = new Date()): Promise<number> {
  const limit = now.getTime() - TRASH_DAYS * DAY;
  const expired = store
    .all('expenses', true)
    .filter((e) => inTrash(e) && e.receipt_id && Date.parse(e.deleted_at!) <= limit);
  for (const e of expired) await purgeExpense(store, e.id, deleteReceipt, now);
  return expired.length;
}
