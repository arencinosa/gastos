import { addDays, localDay } from './dates';
import { normalizeMerchant } from './merchants';
import { round2 } from './money';
import type { Expense } from './types';

/**
 * Reembolsos vinculados a su gasto original (`refund_of`).
 *
 * Un reembolso vinculado no cuenta en el mes en que entró: se descuenta del
 * gasto original, que cuenta solo lo que de verdad costó en su fecha, su
 * categoría y su evento. Si se devolvió todo, el original deja de contar.
 * La lista de gastos sigue mostrando los dos tal como ocurrieron; esto se
 * aplica a los totales, análisis, presupuestos y tendencias.
 */

/** Gasto vivo que puede ser el original de un reembolso. */
function isOriginal(e: Expense | undefined): e is Expense {
  return !!e && !e.deleted_at && !e.transfer_to && e.amount > 0 && !e.refund_of;
}

/**
 * Fracción del original que devuelve el reembolso (negativa: −0,25 = un cuarto).
 * Se compara en la moneda principal; si falta, en la del gasto si es la misma.
 * null si no se puede comparar (aún sin tipo de cambio).
 */
export function refundRatio(refund: Expense, original: Expense): number | null {
  if (refund.amount_base != null && original.amount_base && refund.base_currency === original.base_currency)
    return refund.amount_base / original.amount_base;
  if (refund.currency === original.currency && original.amount) return refund.amount / original.amount;
  return null;
}

/** El original al que se descuenta este reembolso, si está vinculado y se puede descontar. */
export function linkedOriginal(refund: Expense, byId: (id: string) => Expense | undefined): Expense | null {
  if (!refund.refund_of || refund.deleted_at || !(refund.amount < 0) || refund.refund_of === refund.id) return null;
  const original = byId(refund.refund_of);
  return isOriginal(original) && refundRatio(refund, original) != null ? original : null;
}

function scaled<T extends Expense>(e: T, f: number): T {
  const by = (x: number | null | undefined) => (x == null ? x : round2(x * f));
  return {
    ...e,
    amount: round2(e.amount * f),
    amount_base: by(e.amount_base) ?? null,
    amount_event: by(e.amount_event),
    amount_group: by(e.amount_group),
    // el reparto por importes exactos va en la moneda del gasto: se reduce igual
    split:
      e.split?.mode === 'exact' ? { ...e.split, shares: e.split.shares.map((s) => ({ ...s, value: round2(s.value * f) })) } : e.split,
  };
}

/**
 * Los gastos tal como cuentan: cada reembolso vinculado desaparece y su
 * importe se descuenta del original (en todas sus monedas y en el reparto).
 * Si los reembolsos suman más que el original (p. ej. por el tipo de cambio),
 * el original queda en cero. Los reembolsos sin vincular cuentan como siempre,
 * en su fecha. Aplicarlo dos veces no cambia nada.
 */
export function netRefunds<T extends Expense>(expenses: T[]): T[] {
  if (!expenses.some((e) => e.refund_of)) return expenses;
  const byId = new Map<string, T>();
  for (const e of expenses) if (!byId.has(e.id)) byId.set(e.id, e);
  const ratio = new Map<string, number>();
  const dropped = new Set<string>();
  for (const e of expenses) {
    if (dropped.has(e.id)) continue;
    const original = linkedOriginal(e, (id) => byId.get(id));
    if (!original) continue;
    ratio.set(original.id, (ratio.get(original.id) ?? 0) + refundRatio(e, original)!);
    dropped.add(e.id);
  }
  if (!dropped.size) return expenses;
  const out: T[] = [];
  for (const e of expenses) {
    if (dropped.has(e.id)) continue;
    const r = ratio.get(e.id);
    out.push(r == null ? e : scaled(e, Math.max(0, 1 + r)));
  }
  return out;
}

/** Reembolsos vivos vinculados a un gasto, del más antiguo al más reciente. */
export function refundsOf(id: string, expenses: Expense[]): Expense[] {
  return expenses
    .filter((e) => e.refund_of === id && !e.deleted_at && e.amount < 0)
    .sort((a, b) => a.spent_at.localeCompare(b.spent_at));
}

export interface RefundDraft {
  id?: string | null;
  /** Importe con signo (negativo). */
  amount: number;
  currency: string;
  spent_at: string;
  merchant?: string | null;
  name?: string | null;
  category_id?: string | null;
}

/** Palabras que el banco o el recibo añaden al reembolso y no al cargo («AMAZON.COM REFUND»). */
const REFUND_WORDS = /\b(refund(ed)?|return(ed)?|credit|rembourse?ments?|rembours[ée]e?|retour|reembolsos?|devoluci[óo]n|devuelto|reintegro|abono)\b/gi;

/** Comercio o nombre comparable: normalizado y sin las palabras de reembolso. */
function key(s: string | null | undefined): string {
  if (!s) return '';
  const clean = s.replace(REFUND_WORDS, ' ').replace(/\s+/g, ' ').trim();
  return normalizeMerchant(clean) || clean.toLowerCase();
}

/** Hasta cuántos días atrás se buscan gastos que pueda devolver un reembolso. */
export const REFUND_LOOKBACK_DAYS = 365;

/**
 * Gastos que puede estar devolviendo un reembolso, los más probables primero:
 * del mismo comercio (o nombre), por el mismo importe, de la misma categoría y
 * más recientes. Solo gastos anteriores (o del mismo día), de hasta un año antes.
 */
export function refundCandidates(
  draft: RefundDraft,
  expenses: Expense[],
  merchantOf: (e: Expense) => string | null,
  limit = 40,
): Expense[] {
  const day = localDay(draft.spent_at);
  const from = addDays(day, -REFUND_LOOKBACK_DAYS);
  const merchant = key(draft.merchant);
  const name = key(draft.name);
  const magnitude = Math.abs(draft.amount);
  const scored: { e: Expense; score: number }[] = [];
  for (const e of expenses) {
    if (!isOriginal(e) || e.id === draft.id) continue;
    const d = localDay(e.spent_at);
    if (d > day || d < from) continue;
    let score = 0;
    const em = key(merchantOf(e));
    const en = key(e.name);
    if (merchant && (em === merchant || en === merchant)) score += 4;
    else if (name && (en === name || em === name)) score += 3;
    if (draft.category_id && e.category_id === draft.category_id) score += 1;
    if (e.currency === draft.currency) {
      if (Math.abs(e.amount - magnitude) < 0.005) score += 3;
      else if (e.amount < magnitude) score -= 2; // no se devuelve más de lo que costó
    }
    scored.push({ e, score });
  }
  scored.sort((a, b) => b.score - a.score || b.e.spent_at.localeCompare(a.e.spent_at));
  return scored.slice(0, limit).map((x) => x.e);
}

/**
 * El original evidente de un reembolso: el más reciente del mismo comercio (o
 * nombre) por el mismo importe y en la misma moneda, que no esté ya devuelto
 * del todo. null si no hay ninguno claro.
 */
export function obviousOriginal(
  draft: RefundDraft,
  expenses: Expense[],
  merchantOf: (e: Expense) => string | null,
): Expense | null {
  const who = new Set([key(draft.merchant), key(draft.name)].filter(Boolean));
  if (!who.size) return null;
  const magnitude = Math.abs(draft.amount);
  const refunded = new Set(expenses.filter((e) => e.refund_of && !e.deleted_at && e.id !== draft.id).map((e) => e.refund_of!));
  const [best] = refundCandidates(draft, expenses, merchantOf, 200).filter(
    (e) =>
      !refunded.has(e.id) &&
      e.currency === draft.currency &&
      Math.abs(e.amount - magnitude) < 0.005 &&
      (who.has(key(merchantOf(e))) || who.has(key(e.name))),
  );
  return best ?? null;
}
