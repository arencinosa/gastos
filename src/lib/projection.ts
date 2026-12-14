/**
 * Proyección de gastos hacia el futuro, calculada en el dispositivo a partir
 * de los gastos ya registrados. Tres referencias de tiempo:
 *
 * - week: patrón semanal. Promedio de cada día de la semana en las últimas
 *   8 semanas (los lunes se parecen a los lunes).
 * - month: patrón mensual. Promedio de cada día del mes en los últimos 6 meses
 *   completos (el alquiler del día 1, la tarjeta del 15...).
 * - year: patrón anual. Lo que se gastó en ese mismo mes en años anteriores
 *   (hasta 3), repartido entre sus días (diciembre, vacaciones de verano...).
 *
 * Los gastos marcados «fuera del promedio» (vuelos, reservas grandes) no se
 * repiten en los patrones semanal y mensual; en el anual sí, porque un viaje
 * de cada verano suele volver.
 */
import { addDays, localDay, localMonth } from './dates';
import { round2 } from './money';
import { daysBetween, expandSpread } from './spread';
import type { Expense } from './types';

export type Reference = 'week' | 'month' | 'year';

export const REFERENCES: Reference[] = ['week', 'month', 'year'];

/** Semanas de historial del patrón semanal. */
export const WEEKS_BACK = 8;
/** Meses completos de historial del patrón mensual. */
export const MONTHS_BACK = 6;
/** Años anteriores del patrón anual. */
export const YEARS_BACK = 3;

/** Gasto de un día en una categoría (key) ya convertido a la moneda elegida. */
export interface HistoryItem {
  day: string; // YYYY-MM-DD
  key: string;
  value: number;
  /** Fuera del promedio diario: no cuenta en los patrones semanal y mensual. */
  oneOff: boolean;
}

export interface History {
  /** Primer día con gastos registrados. */
  start: string | null;
  /** day -> key -> importe; con y sin los gastos puntuales. */
  all: Map<string, Map<string, number>>;
  regular: Map<string, Map<string, number>>;
}

/**
 * Prepara el historial: los repartidos en varios días cuentan una parte en
 * cada día; los borrados, las transferencias, los ingresos y los que aún no
 * tienen tipo de cambio se ignoran.
 */
export function buildHistory(
  expenses: Expense[],
  valueOf: (e: Expense) => number | null | undefined,
  keyOf: (e: Expense) => string,
  isIncome: (e: Expense) => boolean,
): History {
  const items: HistoryItem[] = [];
  for (const e of expandSpread(expenses)) {
    if (e.deleted_at || e.transfer_to || isIncome(e)) continue;
    const v = valueOf(e);
    if (v == null || !v) continue;
    items.push({ day: localDay(e.spent_at), key: keyOf(e), value: v, oneOff: !!e.exclude_from_average });
  }
  return historyFrom(items);
}

export function historyFrom(items: HistoryItem[]): History {
  const all = new Map<string, Map<string, number>>();
  const regular = new Map<string, Map<string, number>>();
  let start: string | null = null;
  const add = (m: Map<string, Map<string, number>>, it: HistoryItem) => {
    const day = m.get(it.day) ?? new Map<string, number>();
    day.set(it.key, (day.get(it.key) ?? 0) + it.value);
    m.set(it.day, day);
  };
  for (const it of items) {
    if (!start || it.day < start) start = it.day;
    add(all, it);
    if (!it.oneOff) add(regular, it);
  }
  return { start, all, regular };
}

/** Importes por categoría previstos para un día. */
type DayModel = (day: string) => Map<string, number>;

export interface Basis {
  /** Días de historial en los que se basa. */
  from: string;
  to: string;
  /** Semanas, meses o años usados. */
  units: number;
}

interface Model {
  forDay: DayModel;
  basis: Basis;
  /** Días que no tienen dato propio (solo el anual): usan el patrón mensual o el semanal. */
  covers?: (day: string) => boolean;
}

const daysInMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  return localMonth(new Date(y, m - 1 + n, 1));
};
const dow = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

function addInto(target: Map<string, number>, src: Map<string, number> | undefined, factor = 1) {
  if (!src) return;
  for (const [k, v] of src) target.set(k, (target.get(k) ?? 0) + v * factor);
}

/** Patrón semanal: promedio de cada día de la semana en las últimas semanas. */
export function weeklyModel(h: History, today: string): Model | null {
  if (!h.start) return null;
  const to = addDays(today, -1);
  const from = h.start > addDays(today, -7 * WEEKS_BACK) ? h.start : addDays(today, -7 * WEEKS_BACK);
  if (from > to || daysBetween(from, to) < 14) return null;
  const sums = Array.from({ length: 7 }, () => new Map<string, number>());
  const counts = Array(7).fill(0) as number[];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const w = dow(d);
    counts[w]++;
    addInto(sums[w], h.regular.get(d));
  }
  const avg = sums.map((m, w) => {
    const out = new Map<string, number>();
    addInto(out, m, counts[w] ? 1 / counts[w] : 0);
    return out;
  });
  return { forDay: (day) => avg[dow(day)], basis: { from, to, units: Math.round(daysBetween(from, to) / 7) } };
}

/**
 * Patrón mensual: promedio de cada día del mes en los últimos meses completos.
 * Cada día se promedia entre los meses que lo tienen (el 31 solo entre los
 * meses de 31 días).
 */
export function monthlyModel(h: History, today: string): Model | null {
  if (!h.start) return null;
  const current = today.slice(0, 7);
  const months: string[] = [];
  for (let i = 1; i <= MONTHS_BACK; i++) {
    const m = shiftMonth(current, -i);
    if (`${m}-01` < h.start) break; // mes incompleto: empezaste a anotar a mitad
    months.push(m);
  }
  if (!months.length) return null;
  // por día del mes (1..31): suma y número de meses que lo tienen
  const byDom = Array.from({ length: 32 }, () => new Map<string, number>());
  const count = Array(32).fill(0) as number[];
  for (const m of months) {
    const len = daysInMonth(m);
    for (let d = 1; d <= len; d++) {
      count[d]++;
      addInto(byDom[d], h.regular.get(`${m}-${String(d).padStart(2, '0')}`));
    }
  }
  const avg = byDom.map((m, d) => {
    const out = new Map<string, number>();
    addInto(out, m, count[d] ? 1 / count[d] : 0);
    return out;
  });
  const n = months.length;
  const oldest = months[months.length - 1];
  return {
    forDay: (day) => avg[Number(day.slice(8, 10))],
    basis: { from: `${oldest}-01`, to: `${months[0]}-${daysInMonth(months[0])}`, units: n },
  };
}

/**
 * Patrón anual: el mismo mes de años anteriores, repartido por igual entre
 * sus días. Los meses sin datos de otros años no tienen dato propio.
 */
export function yearlyModel(h: History, today: string): Model | null {
  if (!h.start) return null;
  const current = today.slice(0, 7);
  const perMonth = new Map<string, Map<string, number> | null>();
  let oldest: string | null = null;
  const monthAvg = (month: string): Map<string, number> | null => {
    if (perMonth.has(month)) return perMonth.get(month)!;
    const used: string[] = [];
    for (let i = 1; i <= YEARS_BACK; i++) {
      const m = shiftMonth(month, -12 * i);
      if (m >= current || `${m}-01` < h.start!) continue;
      used.push(m);
    }
    let out: Map<string, number> | null = null;
    if (used.length) {
      out = new Map();
      for (const m of used) {
        const len = daysInMonth(m);
        for (let d = 1; d <= len; d++) addInto(out, h.all.get(`${m}-${String(d).padStart(2, '0')}`), 1 / used.length);
      }
      const perDay = new Map<string, number>();
      addInto(perDay, out, 1 / daysInMonth(month));
      out = perDay;
    }
    perMonth.set(month, out);
    return out;
  };
  // hay patrón anual si existe al menos un mes completo de hace un año o más
  for (let i = 12; i < 12 * (YEARS_BACK + 1); i++) {
    const m = shiftMonth(current, -i);
    if (`${m}-01` < h.start) break;
    oldest = m;
  }
  if (!oldest) return null;
  const last = shiftMonth(current, -1);
  const months = (Number(last.slice(0, 4)) - Number(oldest.slice(0, 4))) * 12 + Number(last.slice(5, 7)) - Number(oldest.slice(5, 7)) + 1;
  return {
    forDay: (day) => monthAvg(day.slice(0, 7)) ?? new Map(),
    covers: (day) => monthAvg(day.slice(0, 7)) != null,
    basis: { from: `${oldest}-01`, to: `${last}-${daysInMonth(last)}`, units: Math.floor(months / 12) },
  };
}

export interface Projection {
  reference: Reference;
  /** Del día siguiente a hoy hasta end, ambos incluidos. */
  from: string;
  to: string;
  total: number;
  /** YYYY-MM -> importe previsto. */
  byMonth: Map<string, number>;
  /** Categoría -> importe previsto, de mayor a menor. */
  byKey: [string, number][];
  basis: Basis;
  /** Días que, sin datos del año pasado, usan el patrón mensual o el semanal (solo el anual). */
  filledDays: number;
}

export function modelFor(h: History, ref: Reference, today: string): Model | null {
  if (ref === 'week') return weeklyModel(h, today);
  if (ref === 'month') return monthlyModel(h, today);
  return yearlyModel(h, today);
}

/** Proyecta desde mañana hasta end (incluido). null si no hay historial suficiente. */
export function project(h: History, ref: Reference, today: string, end: string): Projection | null {
  const model = modelFor(h, ref, today);
  if (!model) return null;
  const fallback = ref === 'year' ? (monthlyModel(h, today) ?? weeklyModel(h, today)) : null;
  const from = addDays(today, 1);
  const byMonth = new Map<string, number>();
  const byKey = new Map<string, number>();
  let total = 0;
  let filledDays = 0;
  for (let d = from; d <= end; d = addDays(d, 1)) {
    let day = model.forDay(d);
    if (model.covers && !model.covers(d)) {
      filledDays++;
      day = fallback?.forDay(d) ?? day;
    }
    let sum = 0;
    for (const [k, v] of day) {
      byKey.set(k, (byKey.get(k) ?? 0) + v);
      sum += v;
    }
    const m = d.slice(0, 7);
    byMonth.set(m, (byMonth.get(m) ?? 0) + sum);
    total += sum;
  }
  for (const [m, v] of byMonth) byMonth.set(m, round2(v));
  return {
    reference: ref,
    from,
    to: end,
    total: round2(total),
    byMonth,
    byKey: [...byKey]
      .map(([k, v]) => [k, round2(v)] as [string, number])
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]),
    basis: model.basis,
    filledDays,
  };
}

/** Gastado de verdad por mes, de from a to (YYYY-MM, ambos incluidos). Incluye los puntuales. */
export function actualByMonth(h: History, from: string, to: string): Map<string, number> {
  const out = new Map<string, number>();
  for (let m = from; m <= to; m = shiftMonth(m, 1)) out.set(m, 0);
  for (const [day, keys] of h.all) {
    const m = day.slice(0, 7);
    if (!out.has(m)) continue;
    let s = 0;
    for (const v of keys.values()) s += v;
    out.set(m, out.get(m)! + s);
  }
  for (const [m, v] of out) out.set(m, round2(v));
  return out;
}

/** Último día del mes que está n meses después del de today (0 = este mes). */
export function endOfMonthAfter(today: string, n: number): string {
  const m = shiftMonth(today.slice(0, 7), n);
  return `${m}-${daysInMonth(m)}`;
}

export { shiftMonth };

/**
 * Lo que el patrón preveía para un mes entero, con lo que se sabía el día
 * antes de empezar (sin usar ese mes ni los siguientes). Sirve para comparar
 * la proyección con lo gastado en meses pasados. null si no había historial.
 */
export function forecastMonth(h: History, ref: Reference, month: string): number | null {
  const first = `${month}-01`;
  const model = modelFor(h, ref, first);
  if (!model) return null;
  const fallback = ref === 'year' ? (monthlyModel(h, first) ?? weeklyModel(h, first)) : null;
  const last = `${month}-${daysInMonth(month)}`;
  let total = 0;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const day = model.covers && !model.covers(d) ? (fallback?.forDay(d) ?? model.forDay(d)) : model.forDay(d);
    for (const v of day.values()) total += v;
  }
  return round2(total);
}
