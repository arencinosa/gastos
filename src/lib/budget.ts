import { addDays, localDay } from './dates';
import { t } from './i18n';
import { round2 } from './money';
import { daysBetween, expandSpread, splitAmount } from './spread';
import type { EventBudget, Expense, TripEvent } from './types';

/** Umbrales de aviso por defecto, en porcentaje del límite. */
export const ALERT_LEVELS: readonly number[] = [80, 100];
/** Umbral más alto que se puede elegir (p. ej. 150 % para avisar al pasarse mucho). */
export const MAX_ALERT_LEVEL = 500;

/**
 * Umbrales elegidos, limpios: enteros entre 1 y MAX_ALERT_LEVEL, sin repetir y
 * de menor a mayor. Sin ninguno válido, los de por defecto.
 */
export function alertLevels(list: readonly unknown[] | null | undefined): number[] {
  const ok = (list ?? [])
    .map((n) => Math.round(Number(n)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= MAX_ALERT_LEVEL);
  const out = [...new Set(ok)].sort((a, b) => a - b);
  return out.length ? out : [...ALERT_LEVELS];
}

export interface DayBudget {
  day: string;
  limit: number;
  /** Límite puesto a mano; los demás días se reparten lo que queda. */
  manual: boolean;
  /** Lo gastado ese día que cuenta para el día a día (sin lo excluido del promedio). */
  spent: number;
}

export interface BudgetStatus {
  limit: number;
  /** Todo lo gastado en el evento (también reservas, pagos posteriores y lo excluido del promedio). */
  spent: number;
  remaining: number;
  /**
   * Lo que no es del día a día: gastos antes o después del viaje y los
   * excluidos del promedio (vuelos, reservas grandes). Se descuenta del
   * límite antes de repartirlo entre los días.
   */
  reserved: number;
  /** Lo que queda para repartir entre los días: limit − reserved. */
  pool: number;
  days: DayBudget[];
  /** Los límites puestos a mano suman más que lo disponible para los días. */
  overAllocated: boolean;
  /** Gastos sin convertir a la moneda del evento (no cuentan aún). */
  unconverted: number;
}

/** Límite total válido del evento, o null si no tiene. */
export function budgetOf(ev: TripEvent): EventBudget | null {
  const b = ev.budget;
  return b && Number.isFinite(b.total) && b.total > 0 ? b : null;
}

export function tripDays(ev: TripEvent): string[] {
  const n = Math.max(0, Math.min(daysBetween(ev.start_date, ev.end_date), 366));
  return Array.from({ length: n }, (_, i) => addDays(ev.start_date, i));
}

/**
 * Reparte el disponible entre los días: los ajustados a mano se respetan y el
 * resto se divide a partes iguales (en céntimos exactos) entre los demás.
 */
export function dailyLimits(pool: number, days: string[], manual: Record<string, number> = {}): { limits: Map<string, { limit: number; manual: boolean }>; overAllocated: boolean } {
  const fixed = days.filter((d) => Number.isFinite(manual[d]) && manual[d] >= 0);
  const auto = days.filter((d) => !fixed.includes(d));
  const fixedSum = round2(fixed.reduce((s, d) => s + manual[d], 0));
  const left = round2(pool - fixedSum);
  const parts = auto.length ? splitAmount(Math.max(0, left), auto.length) : [];
  const limits = new Map<string, { limit: number; manual: boolean }>();
  let i = 0;
  for (const d of days) {
    if (fixed.includes(d)) limits.set(d, { limit: round2(manual[d]), manual: true });
    else limits.set(d, { limit: parts[i++], manual: false });
  }
  return { limits, overAllocated: left < 0 };
}

/**
 * Estado del límite de un evento. valueOf da el importe en la moneda del
 * evento; isIncome excluye los ingresos.
 */
export function budgetStatus(
  ev: TripEvent,
  expenses: Expense[],
  valueOf: (e: Expense) => number | null | undefined,
  isIncome: (e: Expense) => boolean = () => false,
): BudgetStatus | null {
  const budget = budgetOf(ev);
  if (!budget) return null;
  const days = tripDays(ev);
  const daySpent = new Map<string, number>();
  let spent = 0;
  let reserved = 0;
  const unconverted = new Set<string>();
  for (const e of expandSpread(expenses)) {
    if (e.deleted_at || e.transfer_to || e.event_id !== ev.id || isIncome(e)) continue;
    const v = valueOf(e);
    if (v == null) {
      unconverted.add(e.id);
      continue;
    }
    spent += v;
    const d = localDay(e.spent_at);
    if (d < ev.start_date || d > ev.end_date || e.exclude_from_average) reserved += v;
    else daySpent.set(d, (daySpent.get(d) ?? 0) + v);
  }
  const pool = round2(budget.total - reserved);
  const { limits, overAllocated } = dailyLimits(pool, days, budget.days);
  return {
    limit: round2(budget.total),
    spent: round2(spent),
    remaining: round2(budget.total - spent),
    reserved: round2(reserved),
    pool,
    days: days.map((d) => ({ day: d, ...limits.get(d)!, spent: round2(daySpent.get(d) ?? 0) })),
    overAllocated,
    unconverted: unconverted.size,
  };
}

/**
 * Cuánto se puede gastar cada día que queda (desde hoy incluido) para no
 * pasarse del total: lo disponible para los días menos lo ya gastado en días
 * anteriores, entre los días que faltan. null si el viaje no está en curso.
 */
export function pacePerDay(s: BudgetStatus, today: string): number | null {
  const left = s.days.filter((d) => d.day >= today);
  if (!left.length || left.length === s.days.length) return null;
  const used = s.days.filter((d) => d.day < today).reduce((sum, d) => sum + d.spent, 0);
  return round2(Math.max(0, s.pool - used) / left.length);
}

/** Umbral más alto alcanzado (de levels) para lo gastado frente al límite, o null. */
export function levelFor(spent: number, limit: number, levels: readonly number[] = ALERT_LEVELS): number | null {
  if (limit <= 0) return spent > 0 && levels.length ? Math.max(...levels) : null;
  const pct = (spent / limit) * 100;
  let out: number | null = null;
  for (const l of levels) if (pct >= l - 1e-9 && (out == null || l > out)) out = l;
  return out;
}

export interface BudgetAlert {
  /** Clave estable para no repetir el aviso: evento, total o día, y nivel. */
  key: string;
  eventId: string;
  scope: 'total' | 'day';
  level: number;
  title: string;
  body: string;
}

/**
 * Avisos que tocan ahora para un evento: el total del evento y el límite de
 * hoy, cada uno con el nivel más alto alcanzado.
 */
export function budgetAlerts(
  ev: TripEvent,
  s: BudgetStatus,
  today: string,
  fmt: (n: number) => string,
  levels: readonly number[] = ALERT_LEVELS,
): BudgetAlert[] {
  const out: BudgetAlert[] = [];
  const name = `${ev.icon ? ev.icon + ' ' : ''}${ev.name}`;
  const total = levelFor(s.spent, s.limit, levels);
  if (total)
    out.push({
      key: `${ev.id}:total:${s.limit}:${total}`,
      eventId: ev.id,
      scope: 'total',
      level: total,
      title: total === 100 ? t('{name}: límite del viaje alcanzado', { name }) : t('{name}: {p} % del límite del viaje', { name, p: Math.floor((s.spent / s.limit) * 100) }),
      body:
        s.remaining < 0
          ? t('Llevas {x} de {y} ({z} por encima).', { x: fmt(s.spent), y: fmt(s.limit), z: fmt(-s.remaining) })
          : t('Llevas {x} de {y}. Quedan {z}.', { x: fmt(s.spent), y: fmt(s.limit), z: fmt(s.remaining) }),
    });
  const day = s.days.find((d) => d.day === today);
  const dayLevel = day ? levelFor(day.spent, day.limit, levels) : null;
  if (day && dayLevel)
    out.push({
      key: `${ev.id}:${today}:${day.limit}:${dayLevel}`,
      eventId: ev.id,
      scope: 'day',
      level: dayLevel,
      title:
        dayLevel === 100
          ? t('{name}: límite de hoy alcanzado', { name })
          : t('{name}: {p} % del límite de hoy', { name, p: day.limit > 0 ? Math.floor((day.spent / day.limit) * 100) : 100 }),
      body:
        day.spent > day.limit
          ? t('Hoy llevas {x} de {y} ({z} por encima).', { x: fmt(day.spent), y: fmt(day.limit), z: fmt(round2(day.spent - day.limit)) })
          : t('Hoy llevas {x} de {y}. Quedan {z}.', { x: fmt(day.spent), y: fmt(day.limit), z: fmt(round2(day.limit - day.spent)) }),
    });
  return out;
}

/** Color según el nivel: normal, cerca del límite o pasado. */
export function levelTone(spent: number, limit: number): 'ok' | 'warn' | 'over' {
  const l = levelFor(spent, limit);
  return l === 100 && spent > limit ? 'over' : l ? 'warn' : 'ok';
}

/**
 * Avisos nuevos: los que no se han mostrado ya. Solo se avisa del umbral más
 * alto alcanzado, y cuenta también como mostrados los inferiores, para no
 * avisar del 80 % después del 100 %.
 * Solo se miran los eventos que no han terminado.
 */
export function newAlerts(
  events: TripEvent[],
  statusOf: (ev: TripEvent) => BudgetStatus | null,
  sent: Record<string, string>,
  today: string,
  fmt: (ev: TripEvent) => (n: number) => string,
  levels: readonly number[] = ALERT_LEVELS,
): BudgetAlert[] {
  const out: BudgetAlert[] = [];
  for (const ev of events) {
    if (ev.deleted_at || ev.end_date < today || !budgetOf(ev)) continue;
    const s = statusOf(ev);
    if (!s) continue;
    for (const a of budgetAlerts(ev, s, today, fmt(ev), levels)) if (!sent[a.key]) out.push(a);
  }
  return out;
}

/** Claves a guardar como mostradas para un aviso (su nivel y los inferiores). */
export function sentKeys(a: BudgetAlert, levels: readonly number[] = ALERT_LEVELS): string[] {
  const prefix = a.key.slice(0, a.key.lastIndexOf(':') + 1);
  return [...new Set([...levels.filter((l) => l < a.level), a.level])].map((l) => prefix + l);
}

/** Olvida los avisos de hace más de 60 días. */
export function pruneSent(sent: Record<string, string>, today: string): Record<string, string> {
  const limit = addDays(today, -60);
  return Object.fromEntries(Object.entries(sent).filter(([, d]) => d >= limit));
}

/**
 * Une los avisos mostrados de dos dispositivos (o de antes y después de
 * cerrar sesión): basta con que uno lo haya mostrado. Se olvidan los viejos.
 */
export function mergeSent(a: Record<string, string>, b: Record<string, string>, today: string): Record<string, string> {
  const out: Record<string, string> = { ...a };
  for (const [k, d] of Object.entries(b)) if (!out[k] || d > out[k]) out[k] = d;
  return pruneSent(out, today);
}
