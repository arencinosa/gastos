/**
 * Recibos escaneados en lote: lo que deja el escáner en una carpeta (o llega
 * por correo) se lee de una vez, se revisa en una lista y se convierte en
 * gastos. Aquí está la lógica pura, con pruebas; la lectura está en ocr.ts y
 * la pantalla en app/scans.tsx.
 */
import { combineLocal } from './dates';
import { findSimilar, type DuplicateReason, type DupItem } from './duplicates';
import { currencyForCountry } from './currencies';
import { suggestEvent } from './events';
import { expenseDupItem, type ReceiptFields } from './receipts';
import type { Expense, TripEvent } from './types';

/** Datos de un recibo del lote, tal como se van a guardar (el usuario puede corregirlos). */
export interface ScanDraft {
  amount: number | null;
  currency: string | null;
  day: string | null;
  time: string | null;
  merchant: string | null;
  name: string | null;
  categoryId: string | null;
  countryCode: string | null;
  city: string | null;
  address: string | null;
  postalCode: string | null;
  isRefund: boolean;
  note: string | null;
}

export const emptyDraft = (): ScanDraft => ({
  amount: null,
  currency: null,
  day: null,
  time: null,
  merchant: null,
  name: null,
  categoryId: null,
  countryCode: null,
  city: null,
  address: null,
  postalCode: null,
  isRefund: false,
  note: null,
});

export function draftFromFields(f: ReceiptFields | null, note: string | null = null): ScanDraft {
  if (!f) return { ...emptyDraft(), note };
  return {
    amount: f.amount,
    currency: f.currency,
    day: f.day,
    time: f.time,
    merchant: f.merchant,
    name: f.name,
    categoryId: f.categoryId,
    countryCode: f.countryCode,
    city: f.city,
    address: f.address,
    postalCode: f.postalCode,
    isRefund: f.isRefund,
    note,
  };
}

/**
 * ¿Una página escaneada está en blanco? Con el alimentador automático y a
 * doble cara, el dorso de cada recibo sale como una página casi vacía (o con
 * algo de ruido que el OCR lee como letras sueltas).
 */
export function isBlankPage(text: string): boolean {
  const words = text.match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return words.length < 3;
}

/** Moneda con la que se guarda: la del recibo; si no, la del país del recibo; si no, la principal. */
export function draftCurrency(d: ScanDraft, baseCurrency: string): string {
  return d.currency ?? currencyForCountry(d.countryCode) ?? baseCurrency;
}

/** Momento del gasto: la fecha y hora del recibo; sin hora, mediodía (como los extractos del banco). */
export function draftSpentAt(d: ScanDraft, today: string): string {
  return combineLocal(d.day ?? today, d.time ?? '12:00');
}

/** ¿Se puede crear ya el gasto? Hace falta al menos el importe. */
export const draftReady = (d: ScanDraft) => d.amount != null && d.amount > 0;

/** Lo que falta o conviene mirar antes de guardar. */
export function draftIssues(d: ScanDraft): ('amount' | 'date' | 'merchant')[] {
  const out: ('amount' | 'date' | 'merchant')[] = [];
  if (!draftReady(d)) out.push('amount');
  if (!d.day) out.push('date');
  if (!d.merchant) out.push('merchant');
  return out;
}

/** El gasto que sale de un recibo del lote (sin id, comercio ni recibo, que pone quien guarda). */
export function expenseFromDraft(
  d: ScanDraft,
  opts: { userId: string | null; baseCurrency: string; today: string; events: TripEvent[]; countryName?: (code: string) => string | null },
): Omit<Expense, 'id' | 'owner_id' | 'group_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'merchant_id'> {
  if (!draftReady(d)) throw new Error('Falta el importe');
  const currency = draftCurrency(d, opts.baseCurrency);
  const magnitude = Math.round(d.amount! * 100) / 100;
  const amount = d.isRefund ? -magnitude : magnitude;
  const same = currency === opts.baseCurrency;
  const day = d.day ?? opts.today;
  const ev = suggestEvent(opts.events, day);
  const country = d.countryCode ? (opts.countryName?.(d.countryCode) ?? null) : null;
  return {
    name: d.name?.trim() || d.merchant?.trim() || null,
    paid_by: opts.userId,
    event_id: ev?.id ?? null,
    category_id: d.categoryId,
    amount,
    currency,
    base_currency: opts.baseCurrency,
    // la conversión de otras monedas la completa la sincronización (fillMissingRates)
    fx_rate: same ? 1 : null,
    amount_base: same ? amount : null,
    spent_at: draftSpentAt(d, opts.today),
    country_code: d.countryCode,
    country,
    region: null,
    city: d.city,
    latitude: null,
    longitude: null,
    address: d.address,
    postal_code: d.postalCode,
    note: d.note?.trim() || null,
    source: 'receipt',
  };
}

export interface BatchDuplicate {
  reason: DuplicateReason;
  /** Gasto ya registrado que se parece. */
  expense?: Expense;
  /** Otro recibo del mismo lote, anterior en la lista (el mismo recibo escaneado dos veces). */
  index?: number;
}

/**
 * Posibles duplicados de cada recibo del lote: con los gastos ya registrados
 * (p. ej. al volver a importar la misma carpeta) y con los recibos anteriores
 * del mismo lote. Mismas reglas que al registrar un gasto (duplicates.ts).
 */
export function batchDuplicates(
  drafts: (ScanDraft | null)[],
  expenses: Expense[],
  opts: { baseCurrency: string; today: string; merchantName: (e: Expense) => string | null },
): (BatchDuplicate | null)[] {
  const items: (DupItem | null)[] = drafts.map((d) =>
    d && draftReady(d)
      ? {
          amount: d.isRefund ? -d.amount! : d.amount!,
          currency: draftCurrency(d, opts.baseCurrency),
          spent_at: draftSpentAt(d, opts.today),
          timeKnown: !!d.time,
          merchant: d.merchant,
          text: [d.name, d.note].filter(Boolean).join(' '),
        }
      : null,
  );
  return items.map((item, i) => {
    if (!item) return null;
    const saved = findSimilar(item, expenses, (e) => (e.deleted_at || e.transfer_to ? null : expenseDupItem(e, opts.merchantName)))[0];
    if (saved) return { reason: saved.reason, expense: saved.item };
    const earlier = findSimilar(
      item,
      items.slice(0, i).map((x, j) => ({ x, j })),
      ({ x }) => x,
    )[0];
    return earlier ? { reason: earlier.reason, index: earlier.item.j } : null;
  });
}

/** Archivos que se pueden importar de una carpeta del escáner (PDF, fotos y correos guardados). */
export function isScanFile(name: string): boolean {
  return !name.startsWith('.') && /\.(pdf|jpe?g|png|webp|heic|eml)$/i.test(name);
}

/** Orden de los archivos de la carpeta: el del nombre, con los números como números (scan2 antes que scan10). */
export function sortScanFiles<T extends { name: string }>(files: T[]): T[] {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}
