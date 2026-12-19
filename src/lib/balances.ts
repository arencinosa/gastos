import { resolveCountryCode } from './countries';
import { addDays, localDay, localMonth, formatDay, formatMonth } from './dates';
import { round2 } from './money';
import { groupAmount, involvesMe, myShareIn } from './splits';
import { placeKey, placeLabel, placeOf, samePlace } from './events';
import { expandSpread } from './spread';
import { netRefunds } from './refunds';
import type { Category, Expense, Merchant, Place, TripEvent } from './types';
import { categoryName, t } from './i18n';
import { countryName, localExpensePlace } from './placeNames';

export type Dimension =
  | 'day'
  | 'week'
  | 'month'
  | 'event'
  | 'category'
  | 'country'
  | 'city'
  | 'merchant'
  | 'event_phase';

export const DIMENSION_LABELS: Record<Dimension, string> = {
  day: 'Día',
  week: 'Semana',
  month: 'Mes',
  event: 'Evento',
  category: 'Categoría',
  country: 'País',
  city: 'Ciudad',
  merchant: 'Comercio',
  event_phase: 'Antes/durante/después',
};

export interface BalanceFilter {
  from?: string; // YYYY-MM-DD inclusive
  to?: string; // YYYY-MM-DD inclusive
  eventId?: string | null; // 'none' = sin evento
  categoryId?: string | null;
  /** Fase 2: 'me' = gastos personales y tu parte de los compartidos; o los de un grupo. */
  scope?: Scope;
  /** Eventos cuyos gastos no cuentan (los excluidos de los totales globales). No se aplica a eventId. */
  excludeEvents?: ReadonlySet<string>;
}

export type Scope = { kind: 'me'; userId: string | null } | { kind: 'group'; groupId: string; currency: string };

/** Valor de un gasto según el ámbito: tu parte en tu moneda o el total en la del grupo. */
export function scopeValue(scope: Scope | undefined, base: string): (e: Expense) => number | null | undefined {
  if (!scope) return (e) => e.amount_base;
  if (scope.kind === 'group') return (e) => groupAmount(e, scope.currency);
  return (e) => myShareIn(e, scope.userId, base);
}

export interface BalanceRow {
  key: string;
  label: string;
  icon?: string | null;
  color?: string | null;
  total: number;
  count: number;
}

export interface BalanceResult {
  total: number;
  count: number;
  /** Gastos excluidos por no tener aún tipo de cambio. */
  unconverted: number;
  /** Ingresos del periodo (categorías de tipo ingreso), aparte de los gastos. */
  income: number;
  /** Parte del total que no cuenta para el promedio diario. */
  excluded: number;
  rows: BalanceRow[];
}

export interface Lookups {
  categories: Map<string, Category>;
  merchants: Map<string, Merchant>;
  events: Map<string, TripEvent>;
  /** Para agrupar por ciudad: une la misma ciudad escrita en otro idioma (ver cityGroups). */
  cities?: CityGroups;
}

export type CityGroups = (e: Expense) => { key: string; label: string } | null;

function cityOf(e: Pick<Expense, 'city' | 'region' | 'country' | 'country_code' | 'latitude' | 'longitude'>): Place | null {
  if (!e.city) return null;
  const p = placeOf(e);
  return p && { ...p, country_code: resolveCountryCode(e.country_code, e.country) };
}

/**
 * Agrupa las ciudades de los gastos que son la misma aunque estén escritas en
 * otro idioma («Valencia, España» y «Valence, Espagne»). Cada grupo se muestra
 * con el nombre que se eligió en un evento o, si no, con el más usado.
 */
export function cityGroups(expenses: Expense[], events: TripEvent[] = []): CityGroups {
  const count = new Map<string, { place: Place; n: number }>();
  const tally = (p: Place, n: number) => {
    const k = placeKey(p);
    const c = count.get(k);
    if (c) c.n += n;
    else count.set(k, { place: p, n });
  };
  for (const ev of events) {
    if (ev.deleted_at) continue;
    for (const p of ev.places ?? []) if (p.kind === 'city') tally({ ...p, country_code: resolveCountryCode(p.country_code, p.country) }, 1e9);
  }
  for (const e of expenses) {
    const p = !e.deleted_at && cityOf(e);
    if (p) tally(p, 1);
  }
  const ordered = [...count.entries()].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
  const groups: { key: string; label: string; members: Place[] }[] = [];
  const byKey = new Map<string, { key: string; label: string }>();
  for (const [k, { place }] of ordered) {
    let g = groups.find((x) => x.members.some((m) => samePlace(m, place)));
    if (!g) {
      g = { key: `city:${k}`, label: placeLabel(place), members: [] };
      groups.push(g);
    }
    g.members.push(place);
    byKey.set(k, g);
  }
  return (e) => {
    const p = cityOf(e);
    return p ? (byKey.get(placeKey(p)) ?? null) : null;
  };
}

/** Los gastos que cuentan con ese filtro. Los reembolsos vinculados ya van descontados de su original. */
export function filterExpenses<T extends Expense>(expenses: T[], f: BalanceFilter): T[] {
  return netRefunds(expenses).filter((e) => {
    if (e.deleted_at || e.transfer_to) return false;
    if (f.scope?.kind === 'me' && !involvesMe(e, f.scope.userId)) return false;
    if (f.scope?.kind === 'group' && e.group_id !== f.scope.groupId) return false;
    const day = localDay(e.spent_at);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (f.eventId === 'none' && e.event_id) return false;
    if (f.eventId && f.eventId !== 'none' && e.event_id !== f.eventId) return false;
    if (!f.eventId && e.event_id && f.excludeEvents?.has(e.event_id)) return false;
    if (f.categoryId && e.category_id !== f.categoryId) return false;
    return true;
  });
}

export function dimensionKey(e: Expense, dim: Dimension, l: Lookups): { key: string; label: string; icon?: string | null; color?: string | null } {
  switch (dim) {
    case 'day': {
      const d = localDay(e.spent_at);
      return { key: d, label: formatDay(d) };
    }
    case 'week': {
      // semanas de lunes a domingo
      const d = localDay(e.spent_at);
      const [y, m, dd] = d.split('-').map(Number);
      const dow = (new Date(y, m - 1, dd).getDay() + 6) % 7;
      const monday = addDays(d, -dow);
      return { key: monday, label: t('Semana del {day}', { day: formatDay(monday) }) };
    }
    case 'month': {
      const m = localMonth(e.spent_at);
      return { key: m, label: formatMonth(m) };
    }
    case 'event': {
      const ev = e.event_id ? l.events.get(e.event_id) : undefined;
      return ev && !ev.deleted_at ? { key: ev.id, label: ev.name } : { key: '', label: t('Sin evento') };
    }
    case 'category': {
      const c = e.category_id ? l.categories.get(e.category_id) : undefined;
      if (c && !c.deleted_at) return { key: c.id, label: categoryName(c), icon: c.icon, color: c.color };
      // categoría de otro miembro del grupo: se agrupa por su nombre
      const snap = e.category_snapshot;
      if (snap) {
        const same = [...l.categories.values()].find((x) => !x.deleted_at && x.name.toLowerCase() === snap.name.toLowerCase());
        if (same) return { key: same.id, label: same.name, icon: same.icon, color: same.color };
        return { key: `name:${snap.name.toLowerCase()}`, label: categoryName(snap), icon: snap.icon, color: snap.color };
      }
      return { key: '', label: t('Sin categoría') };
    }
    case 'country': {
      const code = resolveCountryCode(e.country_code, e.country);
      return e.country || code ? { key: code ?? e.country!, label: countryName(code, e.country) ?? code! } : { key: '', label: t('Sin país') };
    }
    case 'city': {
      const same = l.cities?.(e);
      if (same) return { key: same.key, label: same.label };
      const code = resolveCountryCode(e.country_code, e.country);
      return e.city
        ? { key: `${e.city}|${code ?? e.country ?? ''}`, label: localExpensePlace(e) }
        : { key: '', label: t('Sin ciudad') };
    }
    case 'merchant': {
      const m = e.merchant_id ? l.merchants.get(e.merchant_id) : undefined;
      // se agrupa por nombre normalizado para unir variantes del mismo comercio
      if (m) return { key: m.normalized_name, label: m.name };
      if (e.merchant_name) return { key: e.merchant_name.trim().toLowerCase(), label: e.merchant_name };
      return { key: '', label: t('Sin comercio') };
    }
    case 'event_phase': {
      const ev = e.event_id ? l.events.get(e.event_id) : undefined;
      if (!ev) return { key: '9', label: t('Sin evento') };
      const d = localDay(e.spent_at);
      if (d < ev.start_date) return { key: '0', label: t('Antes (reservas)') };
      if (d > ev.end_date) return { key: '2', label: t('Después (pagos posteriores)') };
      return { key: '1', label: t('Durante') };
    }
  }
}

export function isIncome(e: Expense, l: Lookups): boolean {
  const c = e.category_id ? l.categories.get(e.category_id) : undefined;
  return c?.kind === 'income';
}

/**
 * Agrupa los gastos. Los repartidos en varios días cuentan una parte en cada
 * día (también al filtrar por fechas). Los ingresos se suman aparte salvo que se filtre por una
 * categoría de ingreso. valueOf permite usar otra moneda (la de un evento).
 */
export function computeBalance(
  expenses: Expense[],
  dim: Dimension,
  l: Lookups,
  f: BalanceFilter = {},
  valueOf: (e: Expense) => number | null | undefined = (e) => e.amount_base,
): BalanceResult {
  const rows = new Map<string, BalanceRow>();
  let total = 0;
  let count = 0;
  let unconverted = 0;
  let income = 0;
  let excluded = 0;
  const seen = new Set<string>();
  const seenInRow = new Set<string>();
  for (const e of filterExpenses(expandSpread(expenses), f)) {
    const value = valueOf(e);
    if (value == null) {
      if (!seen.has(`?${e.id}`)) unconverted++;
      seen.add(`?${e.id}`);
      continue;
    }
    if (!f.categoryId && isIncome(e, l)) {
      income += value;
      continue;
    }
    const k = dimensionKey(e, dim, l);
    const row = rows.get(k.key) ?? { ...k, total: 0, count: 0 };
    row.total += value;
    row.count++;
    rows.set(k.key, row);
    total += value;
    if (e.exclude_from_average) excluded += value;
    // un gasto repartido cuenta una sola vez, en el total y en cada fila
    if (!seen.has(e.id)) {
      seen.add(e.id);
      count++;
    }
    const rowKey = `${k.key}\u0000${e.id}`;
    if (seenInRow.has(rowKey)) row.count--;
    seenInRow.add(rowKey);
  }
  const out = [...rows.values()].map((r) => ({ ...r, total: round2(r.total) }));
  if (dim === 'day' || dim === 'week' || dim === 'month') out.sort((a, b) => b.key.localeCompare(a.key));
  else if (dim === 'event_phase') out.sort((a, b) => a.key.localeCompare(b.key));
  else out.sort((a, b) => b.total - a.total);
  return { total: round2(total), count, unconverted, income: round2(income), excluded: round2(excluded), rows: out };
}

/**
 * Promedio por día: lo que cuenta para el promedio dividido entre los días.
 * days es el número de días del periodo (o los transcurridos si sigue en curso).
 */
export function dailyAverage(r: Pick<BalanceResult, 'total' | 'excluded'>, days: number): number {
  return days > 0 ? round2((r.total - r.excluded) / days) : 0;
}

/** Total por moneda original (útil cuando faltan tipos de cambio). */
export function totalsByCurrency(expenses: Expense[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of expenses) {
    if (e.deleted_at || e.transfer_to) continue;
    out[e.currency] = round2((out[e.currency] ?? 0) + e.amount);
  }
  return out;
}
