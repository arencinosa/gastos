import { addDays, localDay, localMonth } from './dates';
import { t } from './i18n';
import { round2 } from './money';
import { daysBetween, expandSpread, splitAmount } from './spread';
import type { Category, EventBudget, Expense, TripEvent } from './types';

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
  /** Evento del aviso (límites de evento y de día). */
  eventId?: string;
  /** Categoría del aviso (presupuesto por categoría); sin ella y con period, el total. */
  categoryId?: string;
  /** Mes (YYYY-MM) o año (YYYY) del presupuesto, para abrir su desglose. */
  period?: string;
  scope: 'total' | 'day' | 'category';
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

/**
 * Olvida los avisos de hace más de 60 días. Los de presupuestos anuales se
 * recuerdan mientras dure su año, para no repetirlos a los dos meses.
 */
export function pruneSent(sent: Record<string, string>, today: string): Record<string, string> {
  const limit = addDays(today, -60);
  const year = today.slice(0, 4);
  return Object.fromEntries(Object.entries(sent).filter(([k, d]) => d >= limit || (k.startsWith('year:') && k.split(':')[2] >= year)));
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

/** Mes («YYYY-MM») o año («YYYY») de un presupuesto. */
export type BudgetPeriod = 'month' | 'year';

/** Si la clave es de un mes (YYYY-MM) o de un año (YYYY). */
export const periodOf = (key: string): BudgetPeriod => (key.length === 4 ? 'year' : 'month');

/** Presupuesto válido (mensual o anual) de una categoría de gasto, o null si no tiene. */
export function categoryBudgetOf(c: Category, period: BudgetPeriod = 'month'): number | null {
  if (c.deleted_at || c.archived || c.kind === 'income') return null;
  return validLimit(period === 'year' ? c.budget_year : c.budget);
}

const validLimit = (b: number | null | undefined): number | null => (b != null && Number.isFinite(b) && b > 0 ? round2(b) : null);

/** Presupuesto total de todos los gastos (mensual y anual), en la moneda principal. */
export interface TotalBudget {
  month?: number | null;
  year?: number | null;
}

export interface CategoryBudgetStatus {
  /** Categoría del presupuesto; null para el total de todos los gastos. */
  category: Category | null;
  /** Mes (YYYY-MM) o año (YYYY). */
  period: string;
  limit: number;
  spent: number;
  remaining: number;
  /** Gastos sin convertir a la moneda principal (no cuentan aún). */
  unconverted: number;
}

/** Id estable de un presupuesto: la categoría o «total». */
export const budgetId = (s: Pick<CategoryBudgetStatus, 'category'>): string => s.category?.id ?? 'total';

/**
 * Estado del presupuesto de cada categoría que lo tenga en el mes (YYYY-MM) o
 * el año (YYYY) dado, con el total de todos los gastos delante si lo hay.
 * valueOf da el importe que cuenta (tu parte, en tu moneda principal). Los
 * gastos repartidos en varios días cuentan solo la parte de ese periodo. El
 * total no cuenta los ingresos.
 */
export function categoryBudgets(
  categories: Category[],
  expenses: Expense[],
  period: string,
  valueOf: (e: Expense) => number | null | undefined,
  total?: TotalBudget | null,
): CategoryBudgetStatus[] {
  const kind = periodOf(period);
  const limits = new Map<string, number>();
  for (const c of categories) {
    const b = categoryBudgetOf(c, kind);
    if (b != null) limits.set(c.id, b);
  }
  const totalLimit = validLimit(kind === 'year' ? total?.year : total?.month);
  if (!limits.size && totalLimit == null) return [];
  const income = new Set(categories.filter((c) => c.kind === 'income').map((c) => c.id));
  const spent = new Map<string, number>();
  const unconverted = new Map<string, Set<string>>();
  const add = (id: string, e: Expense, v: number | null | undefined) => {
    if (v == null) {
      const set = unconverted.get(id) ?? new Set<string>();
      set.add(e.id);
      unconverted.set(id, set);
    } else spent.set(id, (spent.get(id) ?? 0) + v);
  };
  for (const e of expandSpread(expenses)) {
    if (e.deleted_at || e.transfer_to) continue;
    if (!localMonth(e.spent_at).startsWith(period)) continue;
    const inCat = !!e.category_id && limits.has(e.category_id);
    const inTotal = totalLimit != null && !(e.category_id && income.has(e.category_id));
    if (!inCat && !inTotal) continue;
    const v = valueOf(e);
    if (inCat) add(e.category_id!, e, v);
    if (inTotal) add('total', e, v);
  }
  const status = (category: Category | null, limit: number): CategoryBudgetStatus => {
    const id = category?.id ?? 'total';
    const s = round2(spent.get(id) ?? 0);
    return { category, period, limit, spent: s, remaining: round2(limit - s), unconverted: unconverted.get(id)?.size ?? 0 };
  };
  return [
    ...(totalLimit != null ? [status(null, totalLimit)] : []),
    ...categories
      .filter((c) => limits.has(c.id))
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => status(c, limits.get(c.id)!)),
  ];
}

/**
 * Avisos nuevos de los presupuestos (por categoría o total, del mes o del
 * año): el umbral más alto alcanzado en el periodo, si no se ha mostrado ya.
 * Cambiar el presupuesto o empezar un periodo nuevo vuelve a avisar.
 */
export function categoryAlerts(
  list: CategoryBudgetStatus[],
  sent: Record<string, string>,
  fmt: (n: number) => string,
  name: (c: Category) => string,
  levels: readonly number[] = ALERT_LEVELS,
): BudgetAlert[] {
  const out: BudgetAlert[] = [];
  for (const s of list) {
    const level = levelFor(s.spent, s.limit, levels);
    if (!level) continue;
    const year = periodOf(s.period) === 'year';
    const key = `${year ? 'year' : 'cat'}:${budgetId(s)}:${s.period}:${s.limit}:${level}`;
    if (sent[key]) continue;
    const label = s.category ? `${s.category.icon ? s.category.icon + ' ' : ''}${name(s.category)}` : t('Todos los gastos');
    const p = Math.floor((s.spent / s.limit) * 100);
    const x = fmt(s.spent);
    const y = fmt(s.limit);
    out.push({
      key,
      categoryId: s.category?.id,
      period: s.period,
      scope: 'category',
      level,
      title: year
        ? level === 100
          ? t('{name}: presupuesto del año alcanzado', { name: label })
          : t('{name}: {p} % del presupuesto del año', { name: label, p })
        : level === 100
          ? t('{name}: presupuesto del mes alcanzado', { name: label })
          : t('{name}: {p} % del presupuesto del mes', { name: label, p }),
      body: year
        ? s.remaining < 0
          ? t('Este año llevas {x} de {y} ({z} por encima).', { x, y, z: fmt(-s.remaining) })
          : t('Este año llevas {x} de {y}. Quedan {z}.', { x, y, z: fmt(s.remaining) })
        : s.remaining < 0
          ? t('Este mes llevas {x} de {y} ({z} por encima).', { x, y, z: fmt(-s.remaining) })
          : t('Este mes llevas {x} de {y}. Quedan {z}.', { x, y, z: fmt(s.remaining) }),
    });
  }
  return out;
}
