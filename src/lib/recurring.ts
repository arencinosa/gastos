import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { addDays, combineLocal, localDay } from './dates';
import { t } from './i18n';
import { toBase } from './money';
import type { LocalStore } from './store';
import type { Expense, RecurringExpense, RecurringFrequency } from './types';

/** Repeticiones que se crean como mucho de una vez (p. ej. tras meses sin abrir la app). */
const MAX_CATCH_UP = 400;

/** Opciones que se ofrecen al elegir cada cuánto se repite un gasto. */
export const RECURRENCE_OPTIONS: { frequency: RecurringFrequency; interval: number }[] = [
  { frequency: 'weekly', interval: 1 },
  { frequency: 'weekly', interval: 2 },
  { frequency: 'monthly', interval: 1 },
  { frequency: 'monthly', interval: 3 },
  { frequency: 'yearly', interval: 1 },
];

const daysInMonth = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate();

/**
 * Fecha de la repetición n (0 = la primera). Las mensuales y anuales caen el
 * mismo día del mes; si el mes es más corto (p. ej. el 31), el último día.
 */
export function occurrence(start: string, frequency: RecurringFrequency, interval: number, n: number): string {
  const step = Math.max(1, Math.floor(interval || 1));
  if (frequency === 'weekly') return addDays(start, 7 * step * n);
  const [y, m, d] = start.split('-').map(Number);
  const months = (frequency === 'yearly' ? 12 : 1) * step * n;
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month0 = total % 12;
  return localDay(new Date(year, month0, Math.min(d, daysInMonth(year, month0))));
}

/** Repeticiones pendientes de crear hasta hoy (incluido), en orden. */
export function dueDates(r: Pick<RecurringExpense, 'frequency' | 'interval' | 'start_date' | 'end_date' | 'last_date'>, today: string): string[] {
  const out: string[] = [];
  for (let n = 0; out.length < MAX_CATCH_UP; n++) {
    const day = occurrence(r.start_date, r.frequency, r.interval, n);
    if (day > today || (r.end_date && day > r.end_date)) break;
    if (r.last_date && day <= r.last_date) continue;
    out.push(day);
  }
  return out;
}

/** Próxima repetición que se creará, o null si ya terminó. */
export function nextDate(r: Pick<RecurringExpense, 'frequency' | 'interval' | 'start_date' | 'end_date' | 'last_date'>): string | null {
  for (let n = 0; n < 100000; n++) {
    const day = occurrence(r.start_date, r.frequency, r.interval, n);
    if (r.end_date && day > r.end_date) return null;
    if (!r.last_date || day > r.last_date) return day;
  }
  return null;
}

/**
 * Id de la repetición de un día: el mismo en todos los dispositivos, para que
 * si dos la crean a la vez se fundan en un solo gasto al sincronizar.
 */
export function occurrenceId(recurringId: string, day: string): string {
  const h = bytesToHex(sha256(utf8ToBytes(`recurring:${recurringId}:${day}`))).slice(0, 32).split('');
  h[12] = '5'; // formato UUID (versión 5, derivado de un nombre)
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** «Cada mes», «Cada 2 semanas»... */
export function frequencyLabel(frequency: RecurringFrequency, interval: number): string {
  const n = Math.max(1, Math.floor(interval || 1));
  if (frequency === 'weekly') return n === 1 ? t('Cada semana') : t('Cada {n} semanas', { n });
  if (frequency === 'monthly') return n === 1 ? t('Cada mes') : t('Cada {n} meses', { n });
  return n === 1 ? t('Cada año') : t('Cada {n} años', { n });
}

/** Gasto de una repetición, a partir de la plantilla. */
function buildExpense(store: LocalStore, r: RecurringExpense, day: string): Omit<Expense, 'owner_id' | 'deleted_at'> {
  const tpl = r.template;
  const spentAt = combineLocal(day, r.time);
  const base = store.settings.baseCurrency;
  const rate = tpl.currency === base ? 1 : null; // si no, la completa la sincronización con el tipo del día
  const cat = store.get('categories', tpl.category_id);
  const shared = !!tpl.group_id && !!tpl.split;
  // la fecha de la repetición como última edición: cualquier cambio a mano la supera al sincronizar
  const stamp = Date.parse(spentAt) < Date.now() ? spentAt : new Date().toISOString();
  return {
    id: occurrenceId(r.id, day),
    group_id: tpl.group_id,
    created_at: stamp,
    updated_at: stamp,
    name: tpl.name,
    paid_by: tpl.paid_by ?? store.settings.userId,
    event_id: null,
    category_id: tpl.category_id,
    merchant_id: tpl.merchant_id,
    amount: tpl.amount,
    currency: tpl.currency,
    base_currency: base,
    fx_rate: rate,
    amount_base: toBase(tpl.amount, tpl.currency, base, rate),
    spent_at: spentAt,
    country_code: tpl.country_code,
    country: tpl.country,
    region: tpl.region,
    city: tpl.city,
    latitude: tpl.latitude,
    longitude: tpl.longitude,
    note: tpl.note,
    source: 'manual',
    split: shared ? tpl.split : null,
    exclude_from_average: tpl.exclude_from_average ?? null,
    category_snapshot: shared ? (cat ? { name: cat.name, names: cat.names ?? null, icon: cat.icon, color: cat.color } : (tpl.category_snapshot ?? null)) : null,
    merchant_name: shared ? (store.get('merchants', tpl.merchant_id)?.name ?? tpl.merchant_name ?? null) : null,
    recurring_id: r.id,
  };
}

/**
 * Crea los gastos de las repeticiones que ya tocan. Con cuenta, se llama tras
 * descargar los cambios, para no rehacer una repetición que otro dispositivo
 * ya creó y se editó o borró. Con `only`, solo esa serie (p. ej. una recién
 * creada con fecha pasada, que ningún otro dispositivo conoce aún).
 * Devuelve cuántos gastos creó.
 */
export function generateRecurring(store: LocalStore, now: Date = new Date(), only?: string): number {
  const today = localDay(now);
  let created = 0;
  for (const r of store.all('recurring')) {
    if (r.paused || (only && r.id !== only)) continue;
    // grupo que el dispositivo aún no tiene (o que dejaste): se espera
    if (r.template.group_id && !store.group(r.template.group_id)) continue;
    const days = dueDates(r, today);
    if (!days.length) continue;
    for (const day of days) {
      const id = occurrenceId(r.id, day);
      if (store.get('expenses', id)) continue; // ya existe, o se borró a mano
      store.insert('expenses', buildExpense(store, r, day));
      created++;
    }
    store.update('recurring', r.id, { last_date: days[days.length - 1] });
  }
  return created;
}

/** Plantilla a partir de un gasto ya guardado. */
export function templateFrom(e: Expense): RecurringExpense['template'] {
  return {
    name: e.name ?? null,
    paid_by: e.paid_by,
    category_id: e.category_id,
    merchant_id: e.merchant_id,
    amount: e.amount,
    currency: e.currency,
    country_code: e.country_code,
    country: e.country,
    region: e.region,
    city: e.city,
    latitude: e.latitude,
    longitude: e.longitude,
    note: e.note,
    split: e.split ?? null,
    exclude_from_average: e.exclude_from_average ?? null,
    category_snapshot: e.category_snapshot ?? null,
    merchant_name: e.merchant_name ?? null,
    group_id: e.group_id,
  };
}
