import { addDays, localDay } from './dates';
import { placeFields, suggestPlace } from './events';
import { equalSplit } from './splits';
import type { Category, Expense, GroupInfo, TripEvent } from './types';

/**
 * Asignar varios gastos a la vez a un evento o a un grupo (desde la selección
 * de la lista o al descubrir los gastos de las fechas de un evento).
 * Aquí solo se calculan los cambios; los tipos de cambio que falten los
 * completa fillMissingRates y los recibos se vuelven a cifrar en la pantalla.
 */

/** Cambios para pasar un gasto a otro evento (null = sin evento), o null si ya está ahí. */
export function eventPatch(e: Expense, ev: TripEvent | null): Partial<Expense> | null {
  const id = ev?.id ?? null;
  if (e.event_id === id) return null;
  const patch: Partial<Expense> = { event_id: id };
  // el importe en la moneda del evento solo sirve si el nuevo usa la misma moneda
  if (!ev?.base_currency || e.event_currency !== ev.base_currency)
    Object.assign(patch, { event_currency: null, event_fx_rate: null, amount_event: null });
  // si el gasto no tiene lugar, toma el del evento en su fecha
  if (ev && !e.country && !e.city && !e.region) {
    const place = suggestPlace(ev, localDay(e.spent_at));
    if (place) Object.assign(patch, placeFields(place));
  }
  return patch;
}

export type GroupBlock = 'transfer' | 'not_owner';

/**
 * Por qué no se puede cambiar el grupo de un gasto, o null si se puede.
 * Solo quien creó un gasto lo saca de un grupo o lo pasa a otro; los pagos
 * para saldar deudas no se mueven.
 */
export function groupBlock(e: Expense, me: string | null): GroupBlock | null {
  if (e.transfer_to) return 'transfer';
  if (e.owner_id && e.owner_id !== me) return 'not_owner';
  return null;
}

/**
 * Cambios para compartir un gasto en un grupo (null = solo mío), o null si ya
 * está ahí. Al entrar en un grupo se reparte a partes iguales entre todos los
 * miembros y, si quien pagó no es miembro, pasa a haber pagado el usuario.
 */
export function groupPatch(
  e: Expense,
  group: GroupInfo | null,
  me: string | null,
  lookup: { category: (id: string | null) => Category | undefined; merchant: (id: string | null) => string | null },
): Partial<Expense> | null {
  const id = group?.id ?? null;
  if ((e.group_id ?? null) === id) return null;
  if (!group)
    return {
      group_id: null,
      paid_by: me ?? e.paid_by,
      split: null,
      group_currency: null,
      group_fx_rate: null,
      amount_group: null,
      category_snapshot: null,
      merchant_name: null,
    };
  const members = group.members.map((m) => m.user_id);
  const cat = lookup.category(e.category_id);
  return {
    group_id: group.id,
    paid_by: e.paid_by && members.includes(e.paid_by) ? e.paid_by : (me ?? e.paid_by),
    split: equalSplit(members),
    group_currency: null,
    group_fx_rate: null,
    amount_group: null,
    // los demás miembros no tienen tus categorías ni tus comercios: se copia el nombre
    category_snapshot: cat ? { name: cat.name, names: cat.names ?? null, icon: cat.icon, color: cat.color } : (e.category_snapshot ?? null),
    merchant_name: lookup.merchant(e.merchant_id) ?? e.merchant_name ?? null,
  };
}

/** Días (YYYY-MM-DD) en los que buscar gastos de un evento, con margen antes y después. */
export function eventWindow(ev: Pick<TripEvent, 'start_date' | 'end_date'>, before = 0, after = 0): { from: string; to: string } {
  return { from: addDays(ev.start_date, -before), to: addDays(ev.end_date, after) };
}

export interface Candidate {
  e: Expense;
  /** Evento al que ya pertenece (otro distinto), si lo hay. */
  otherEvent: TripEvent | null;
  /** Si se propone marcado: los de las fechas del evento que aún no tienen evento. */
  suggested: boolean;
}

/**
 * Gastos registrados en las fechas de un evento (o en un margen alrededor)
 * que aún no están en él, del más antiguo al más reciente. Se proponen
 * marcados los que no tienen evento y caen dentro de las fechas del evento;
 * los del margen (reservas, pagos posteriores) se dejan a elección.
 */
export function discoverForEvent(
  ev: TripEvent,
  expenses: Expense[],
  events: (id: string | null) => TripEvent | undefined,
  range = eventWindow(ev),
): Candidate[] {
  return expenses
    .filter((e) => !e.deleted_at && !e.transfer_to && e.event_id !== ev.id)
    .filter((e) => {
      const day = localDay(e.spent_at);
      return day >= range.from && day <= range.to;
    })
    .sort((a, b) => a.spent_at.localeCompare(b.spent_at))
    .map((e) => {
      const other = events(e.event_id);
      const otherEvent = other && !other.deleted_at ? other : null;
      const day = localDay(e.spent_at);
      return { e, otherEvent, suggested: !otherEvent && day >= ev.start_date && day <= ev.end_date };
    });
}
