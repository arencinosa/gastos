import { addDays, combineLocal, localDay, localTime } from './dates';
import { round2 } from './money';
import { netRefunds } from './refunds';
import type { Expense } from './types';

/** Parte de un gasto repartido: índice (desde 0) y número de partes. */
export interface SpreadPart {
  index: number;
  of: number;
}

export type ExpensePart = Expense & { part?: SpreadPart };

export function spreadDays(e: Expense): number {
  const n = Math.floor(e.spread_days ?? 1);
  return Number.isFinite(n) && n > 1 ? Math.min(n, 366) : 1;
}

/** Divide un importe en n partes de céntimos que suman exactamente el total. */
export function splitAmount(total: number, n: number): number[] {
  const cents = Math.round(total * 100);
  const base = Math.trunc(cents / n);
  const rest = cents - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < Math.abs(rest) ? Math.sign(rest) : 0)) / 100);
}

/**
 * Convierte cada gasto repartido en una parte por día (misma hora, días
 * seguidos). Los demás se devuelven tal cual. Las partes conservan el id del
 * gasto original, para poder abrirlo. Antes, los reembolsos vinculados se
 * descuentan de su gasto original (ver netRefunds): así cuentan en todos los
 * totales que parten de aquí.
 */
export function expandSpread(expenses: Expense[]): ExpensePart[] {
  const out: ExpensePart[] = [];
  for (const e of netRefunds(expenses)) {
    const n = spreadDays(e);
    if (n === 1) {
      out.push(e);
      continue;
    }
    const day = localDay(e.spent_at);
    const time = localTime(e.spent_at);
    const amount = splitAmount(e.amount, n);
    const base = e.amount_base == null ? null : splitAmount(e.amount_base, n);
    const ev = e.amount_event == null ? null : splitAmount(e.amount_event, n);
    const grp = e.amount_group == null ? null : splitAmount(e.amount_group, n);
    for (let i = 0; i < n; i++) {
      out.push({
        ...e,
        spent_at: i === 0 ? e.spent_at : combineLocal(addDays(day, i), time),
        amount: amount[i],
        amount_base: base ? base[i] : null,
        amount_event: ev ? ev[i] : e.amount_event,
        amount_group: grp ? grp[i] : e.amount_group,
        part: { index: i, of: n },
      });
    }
  }
  return out;
}

/** Une las partes de un mismo gasto sumando sus importes (para listar). */
export function mergeParts(parts: ExpensePart[]): ExpensePart[] {
  const byId = new Map<string, ExpensePart & { partCount?: number }>();
  for (const p of parts) {
    const prev = byId.get(p.id);
    if (!prev) {
      byId.set(p.id, { ...p });
      continue;
    }
    prev.amount = round2(prev.amount + p.amount);
    if (prev.amount_base != null && p.amount_base != null) prev.amount_base = round2(prev.amount_base + p.amount_base);
    if (prev.amount_event != null && p.amount_event != null) prev.amount_event = round2(prev.amount_event + p.amount_event);
    if (prev.amount_group != null && p.amount_group != null) prev.amount_group = round2(prev.amount_group + p.amount_group);
    if (prev.part && p.part) prev.part = { index: Math.min(prev.part.index, p.part.index), of: prev.part.of };
  }
  return [...byId.values()];
}

/** Días entre dos fechas YYYY-MM-DD, ambas incluidas. */
export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) + 1;
}
