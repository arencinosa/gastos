/**
 * Tendencias de gasto: patrones que se repiten en el historial, como «sueles
 * gastar unos 50 $ en gasolina cada dos semanas». Todo se calcula en el
 * dispositivo a partir de los gastos ya descifrados.
 *
 * detectRecurring() es la pieza reutilizable (p. ej. para proyectar gastos):
 * devuelve cada patrón con su intervalo, importe típico y próxima fecha.
 */
import { dimensionKey, filterExpenses, isIncome, type Lookups, type Scope } from './balances';
import { addDays, formatDay, localDay } from './dates';
import { lang, t } from './i18n';
import { formatMoney, round2 } from './money';
import { normalizeMerchant } from './merchants';
import { daysBetween, expandSpread } from './spread';
import type { Expense } from './types';

export type Cadence = 'weekly' | 'biweekly' | 'monthly' | 'bimonthly' | 'quarterly' | 'yearly' | 'days';

/** Un gasto que se repite con regularidad (por comercio, nombre o categoría). */
export interface RecurringPattern {
  /** 'merchant' y 'category' se pueden abrir en el desglose con la misma clave. */
  kind: 'merchant' | 'name' | 'category';
  key: string;
  label: string;
  icon?: string | null;
  cadence: Cadence;
  /** Días entre una vez y la siguiente (mediana). */
  intervalDays: number;
  /** Importe típico de cada vez (mediana). */
  amount: number;
  /** Cuántas veces aparece en el periodo analizado. */
  occurrences: number;
  first: string; // YYYY-MM-DD
  last: string; // YYYY-MM-DD
  /** Fecha esperada de la próxima vez. */
  next: string;
  /** Proporción de intervalos que encajan con el patrón (0–1). */
  regularity: number;
  /** El importe apenas cambia (p. ej. una suscripción). */
  fixedAmount: boolean;
}

/** Gasto que no tiene un día fijo pero se repite cada semana (p. ej. el mercado). */
export interface WeeklyHabit {
  kind: 'merchant' | 'name' | 'category';
  key: string;
  label: string;
  icon?: string | null;
  /** Promedio por semana en las semanas analizadas. */
  perWeek: number;
  /** Veces por semana, de media. */
  timesPerWeek: number;
  weeks: number;
}

/** Categoría que sube o baja respecto a los meses anteriores. */
export interface CategoryChange {
  key: string;
  label: string;
  icon?: string | null;
  /** Promedio mensual de los últimos meses completos. */
  recent: number;
  /** Promedio mensual de los meses anteriores a esos. */
  before: number;
  /** Variación relativa: 0.3 = 30 % más. */
  change: number;
  months: number;
}

export interface WeekdayPeak {
  /** 0 = domingo … 6 = sábado. */
  weekday: number;
  /** Promedio gastado ese día de la semana. */
  average: number;
  /** Promedio de un día cualquiera. */
  overall: number;
}

export interface TrendSummary {
  /** Promedio mensual de los últimos meses completos (null si no hay historial). */
  monthly: { average: number; months: number } | null;
  recurring: RecurringPattern[];
  habits: WeeklyHabit[];
  changes: CategoryChange[];
  weekday: WeekdayPeak | null;
}

export interface TrendOptions {
  /** Hoy, YYYY-MM-DD (para pruebas). */
  today?: string;
  scope?: Scope;
  amountOf?: (e: Expense) => number | null | undefined;
  /** Días hacia atrás que se analizan para los patrones (por defecto, un año). */
  lookbackDays?: number;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Intervalo típico de cada ritmo, en días. */
export const CADENCE_DAYS: Record<Exclude<Cadence, 'days'>, number> = {
  weekly: 7,
  biweekly: 14,
  monthly: 30.44,
  bimonthly: 60.88,
  quarterly: 91.31,
  yearly: 365.25,
};

/** Ritmo con nombre más cercano a un intervalo, o 'days' si no encaja con ninguno. */
export function cadenceOf(interval: number): Cadence {
  if (interval >= 6 && interval <= 8) return 'weekly';
  if (interval >= 12 && interval <= 16) return 'biweekly';
  if (interval >= 26 && interval <= 35) return 'monthly';
  if (interval >= 55 && interval <= 66) return 'bimonthly';
  if (interval >= 84 && interval <= 98) return 'quarterly';
  if (interval >= 345 && interval <= 385) return 'yearly';
  return 'days';
}

interface Occurrence {
  day: string;
  value: number;
}

interface Bucket {
  kind: RecurringPattern['kind'];
  key: string;
  label: string;
  icon?: string | null;
  /** día -> importe (varios gastos el mismo día cuentan como una vez). */
  days: Map<string, number>;
  /** Comercio/nombre de cada gasto, para no repetir una categoría que ya explican sus comercios. */
  sources: Map<string, number>;
  /** Categoría de cada gasto (para comercios y nombres). */
  categories: Map<string, number>;
}

/** Gastos válidos para las tendencias: sin ingresos, traspasos ni borrados, con importe convertido. */
function usable(expenses: Expense[], l: Lookups, o: TrendOptions, from?: string, to?: string): { e: Expense; value: number }[] {
  const valueOf = o.amountOf ?? ((e: Expense) => e.amount_base);
  const out: { e: Expense; value: number }[] = [];
  for (const e of filterExpenses(expenses, { scope: o.scope, from, to })) {
    if (isIncome(e, l)) continue;
    const value = valueOf(e);
    if (value == null || value <= 0) continue;
    out.push({ e, value });
  }
  return out;
}

/** Comercio del gasto o, si no tiene, su nombre normalizado. */
function sourceOf(e: Expense, l: Lookups): { kind: 'merchant' | 'name'; key: string; label: string } | null {
  const m = dimensionKey(e, 'merchant', l);
  if (m.key) return { kind: 'merchant', key: m.key, label: m.label };
  const name = e.name?.trim();
  const key = name ? normalizeMerchant(name) : '';
  return key ? { kind: 'name', key, label: name! } : null;
}

function buckets(rows: { e: Expense; value: number }[], l: Lookups): Bucket[] {
  const map = new Map<string, Bucket>();
  const add = (kind: Bucket['kind'], key: string, label: string, icon: string | null | undefined, day: string, value: number, source: string, category: string) => {
    const id = `${kind}:${key}`;
    const b = map.get(id) ?? { kind, key, label, icon, days: new Map(), sources: new Map(), categories: new Map() };
    b.days.set(day, (b.days.get(day) ?? 0) + value);
    b.sources.set(source, (b.sources.get(source) ?? 0) + 1);
    b.categories.set(category, (b.categories.get(category) ?? 0) + 1);
    map.set(id, b);
  };
  for (const { e, value } of rows) {
    const day = localDay(e.spent_at);
    const src = sourceOf(e, l);
    const srcId = src ? `${src.kind}:${src.key}` : '';
    const c = dimensionKey(e, 'category', l);
    if (src) add(src.kind, src.key, src.label, null, day, value, srcId, c.key);
    if (c.key) add('category', c.key, c.label, c.icon, day, value, srcId, c.key);
  }
  return [...map.values()];
}

/** La clave más frecuente. */
function dominant(counts: Map<string, number>): string {
  let best = '';
  let max = 0;
  for (const [k, n] of counts) if (n > max) [best, max] = [k, n];
  return best;
}

/**
 * Quita las categorías cuyos gastos ya explican sobre todo (60 %) los comercios
 * o nombres de `named`: «Gasolina» no aporta nada si siempre es la misma gasolinera.
 */
function withoutCoveredCategories<T extends { kind: string; key: string; sources: Map<string, number> }>(
  items: T[],
  named: { kind: string; key: string }[],
): T[] {
  const ids = new Set(named.filter((p) => p.kind !== 'category').map((p) => `${p.kind}:${p.key}`));
  return items.filter((p) => {
    if (p.kind !== 'category') return true;
    let total = 0;
    let covered = 0;
    for (const [src, n] of p.sources) {
      total += n;
      if (ids.has(src)) covered += n;
    }
    return covered < total * 0.6;
  });
}

/**
 * Gastos que se repiten con un intervalo regular (semanal, quincenal, mensual,
 * cada N días…). Necesita al menos 3 veces, que la mayoría de los intervalos se
 * parezcan y que el patrón siga vivo (la última vez no queda muy atrás).
 * Ordenados por lo que suponen al año.
 */
export function detectRecurring(expenses: Expense[], l: Lookups, o: TrendOptions = {}): RecurringPattern[] {
  const today = o.today ?? localDay(new Date());
  const from = addDays(today, -(o.lookbackDays ?? 365));
  const rows = usable(expenses, l, o, from, today);
  const found: (RecurringPattern & Pick<Bucket, 'sources' | 'categories'>)[] = [];
  for (const b of buckets(rows, l)) {
    const occ: Occurrence[] = [...b.days.entries()].map(([day, value]) => ({ day, value })).sort((a, b) => a.day.localeCompare(b.day));
    if (occ.length < 3) continue;
    const gaps = occ.slice(1).map((x, i) => daysBetween(occ[i].day, x.day) - 1);
    const m = median(gaps);
    // más de una vez por semana no es un ritmo sino un hábito (ver weeklyHabits)
    if (m < 6) continue;
    const tolerance = Math.max(3, m * 0.25);
    const fit = gaps.filter((g) => Math.abs(g - m) <= tolerance).length / gaps.length;
    if (fit < 0.7) continue;
    // los patrones cortos piden más repeticiones para no confundirse con casualidades
    if (m < 20 && occ.length < 4) continue;
    const last = occ[occ.length - 1].day;
    const since = daysBetween(last, today) - 1;
    if (since > m * 2 + 3) continue; // ya no se repite
    const values = occ.map((x) => x.value);
    const amount = round2(median(values));
    const spread = Math.max(...values) - Math.min(...values);
    const cadence = cadenceOf(m);
    const interval = cadence === 'days' ? Math.round(m) : CADENCE_DAYS[cadence];
    let next = addDays(last, Math.round(interval));
    while (next < today) next = addDays(next, Math.round(interval));
    found.push({
      kind: b.kind,
      key: b.key,
      label: b.label,
      icon: b.icon,
      cadence,
      intervalDays: Math.round(m * 10) / 10,
      amount,
      occurrences: occ.length,
      first: occ[0].day,
      last,
      next,
      regularity: round2(fit),
      fixedAmount: amount > 0 && spread <= amount * 0.05,
      sources: b.sources,
      categories: b.categories,
    });
  }
  // Si la categoría se repite más a menudo que uno de sus comercios (p. ej. cenar
  // fuera cada semana, cada vez en un sitio), lo que cuenta es la categoría. Los
  // importes fijos (suscripciones) se mantienen siempre.
  const byCategory = new Map(found.filter((p) => p.kind === 'category').map((p) => [p.key, p]));
  const kept = found.filter((p) => {
    if (p.kind === 'category' || p.fixedAmount) return true;
    const cat = byCategory.get(dominant(p.categories));
    return !cat || cat.intervalDays >= p.intervalDays * 0.8;
  });
  return withoutCoveredCategories(kept, kept)
    .map(({ sources: _s, categories: _c, ...p }) => p)
    .sort((a, b) => b.amount * (365 / b.intervalDays) - a.amount * (365 / a.intervalDays));
}

/**
 * Gastos frecuentes sin un día fijo (varias veces por semana o casi todas las
 * semanas): se resumen como un promedio semanal. Mira las últimas `weeks` semanas
 * completas y pide gasto en al menos 3 de cada 4.
 */
export function weeklyHabits(
  expenses: Expense[],
  l: Lookups,
  o: TrendOptions & { weeks?: number; covered?: { kind: string; key: string }[] } = {},
): WeeklyHabit[] {
  const today = o.today ?? localDay(new Date());
  const weeks = o.weeks ?? 8;
  const to = addDays(today, -1);
  const from = addDays(today, -weeks * 7);
  const rows = usable(expenses, l, o, from, to);
  const out: (WeeklyHabit & Pick<Bucket, 'sources' | 'categories'>)[] = [];
  for (const b of buckets(rows, l)) {
    const days = [...b.days.keys()];
    const weeksWith = new Set(days.map((d) => Math.floor((daysBetween(from, d) - 1) / 7))).size;
    if (weeksWith < Math.ceil(weeks * 0.75) || days.length < weeks) continue;
    const total = [...b.days.values()].reduce((s, v) => s + v, 0);
    out.push({
      kind: b.kind,
      key: b.key,
      label: b.label,
      icon: b.icon,
      perWeek: round2(total / weeks),
      timesPerWeek: Math.round((days.length / weeks) * 10) / 10,
      weeks,
      sources: b.sources,
      categories: b.categories,
    });
  }
  // los comercios que ya son un ritmo regular también explican la categoría
  const recurring = o.covered ?? [];
  return withoutCoveredCategories(out, [...out, ...recurring])
    .map(({ sources: _s, categories: _c, ...p }) => p)
    .sort((a, b) => b.perWeek - a.perWeek);
}

/** Meses YYYY-MM completos anteriores al de `today`, del más antiguo al más reciente. */
function previousMonths(today: string, n: number): string[] {
  const [y, m] = today.split('-').map(Number);
  const out: string[] = [];
  for (let i = n; i >= 1; i--) {
    const d = new Date(y, m - 1 - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

/** Total por mes y por categoría (los repartidos en varios días cuentan en cada día). */
function monthlyByCategory(expenses: Expense[], l: Lookups, o: TrendOptions, months: string[]) {
  const from = `${months[0]}-01`;
  const lastMonth = months[months.length - 1];
  const [ly, lm] = lastMonth.split('-').map(Number);
  const to = localDay(new Date(ly, lm, 0));
  const totals = new Map<string, number>(); // mes -> total
  const cats = new Map<string, { label: string; icon?: string | null; months: Map<string, number> }>();
  for (const { e, value } of usable(expandSpread(expenses), l, o, from, to)) {
    const month = localDay(e.spent_at).slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + value);
    const c = dimensionKey(e, 'category', l);
    const row = cats.get(c.key) ?? { label: c.label, icon: c.icon, months: new Map() };
    row.months.set(month, (row.months.get(month) ?? 0) + value);
    cats.set(c.key, row);
  }
  return { totals, cats };
}

/**
 * Categorías que han subido o bajado: promedio mensual de los últimos `months`
 * meses completos frente a los `months` anteriores. Solo cambios de al menos
 * un 25 % y que pesen algo en el gasto del mes.
 */
export function categoryChanges(expenses: Expense[], l: Lookups, o: TrendOptions & { months?: number } = {}): CategoryChange[] {
  const today = o.today ?? localDay(new Date());
  const n = o.months ?? 3;
  const all = previousMonths(today, n * 2);
  const { totals, cats } = monthlyByCategory(expenses, l, o, all);
  const firstWithData = all.findIndex((m) => (totals.get(m) ?? 0) > 0);
  // hace falta historial en los dos tramos
  if (firstWithData < 0 || firstWithData >= n) return [];
  const before = all.slice(firstWithData, n);
  const recent = all.slice(n);
  const avgMonth = recent.reduce((s, m) => s + (totals.get(m) ?? 0), 0) / recent.length;
  const out: CategoryChange[] = [];
  for (const [key, c] of cats) {
    if (!key) continue;
    const r = recent.reduce((s, m) => s + (c.months.get(m) ?? 0), 0) / recent.length;
    const b = before.reduce((s, m) => s + (c.months.get(m) ?? 0), 0) / before.length;
    if (b <= 0 || r <= 0) continue;
    const change = (r - b) / b;
    if (Math.abs(change) < 0.25 || Math.abs(r - b) < avgMonth * 0.03) continue;
    out.push({ key, label: c.label, icon: c.icon, recent: round2(r), before: round2(b), change: round2(change), months: n });
  }
  return out.sort((a, b) => Math.abs(b.recent - b.before) - Math.abs(a.recent - a.before));
}

/** Promedio mensual de los últimos `months` meses completos con gastos. */
export function monthlyAverage(expenses: Expense[], l: Lookups, o: TrendOptions & { months?: number } = {}): TrendSummary['monthly'] {
  const today = o.today ?? localDay(new Date());
  const all = previousMonths(today, o.months ?? 3);
  const { totals } = monthlyByCategory(expenses, l, o, all);
  const first = all.findIndex((m) => (totals.get(m) ?? 0) > 0);
  if (first < 0) return null;
  const months = all.slice(first);
  const sum = months.reduce((s, m) => s + (totals.get(m) ?? 0), 0);
  return { average: round2(sum / months.length), months: months.length };
}

/**
 * Día de la semana en que más se gasta (últimas `weeks` semanas), si destaca:
 * al menos un 40 % por encima del promedio diario. Sin los gastos fuera del promedio.
 */
export function weekdayPeak(expenses: Expense[], l: Lookups, o: TrendOptions & { weeks?: number } = {}): WeekdayPeak | null {
  const today = o.today ?? localDay(new Date());
  const weeks = o.weeks ?? 12;
  const to = addDays(today, -1);
  const from = addDays(today, -weeks * 7);
  const rows = usable(expandSpread(expenses), l, o, from, to).filter(({ e }) => !e.exclude_from_average);
  if (rows.length < 20) return null;
  const sums = [0, 0, 0, 0, 0, 0, 0];
  for (const { e, value } of rows) sums[new Date(e.spent_at).getDay()] += value;
  // cada día de la semana aparece `weeks` veces en el periodo
  const avgs = sums.map((s) => s / weeks);
  const overall = avgs.reduce((s, x) => s + x, 0) / 7;
  let best = 0;
  for (let i = 1; i < 7; i++) if (avgs[i] > avgs[best]) best = i;
  if (!overall || avgs[best] < overall * 1.4) return null;
  return { weekday: best, average: round2(avgs[best]), overall: round2(overall) };
}

/** Todas las tendencias juntas. */
export function summarizeTrends(expenses: Expense[], l: Lookups, o: TrendOptions = {}): TrendSummary {
  const recurring = detectRecurring(expenses, l, o);
  const inRecurring = new Set(recurring.map((p) => `${p.kind}:${p.key}`));
  return {
    monthly: monthlyAverage(expenses, l, o),
    recurring,
    habits: weeklyHabits(expenses, l, { ...o, covered: recurring }).filter((h) => !inRecurring.has(`${h.kind}:${h.key}`)),
    changes: categoryChanges(expenses, l, o),
    weekday: weekdayPeak(expenses, l, o),
  };
}

// ---------------------------------------------------------------------------
// Textos

/** «cada dos semanas», «cada mes», «cada 10 días»… */
export function cadenceText(p: Pick<RecurringPattern, 'cadence' | 'intervalDays'>): string {
  switch (p.cadence) {
    case 'weekly':
      return t('cada semana');
    case 'biweekly':
      return t('cada dos semanas');
    case 'monthly':
      return t('cada mes');
    case 'bimonthly':
      return t('cada dos meses');
    case 'quarterly':
      return t('cada tres meses');
    case 'yearly':
      return t('cada año');
    case 'days':
      return t('cada {n} días', { n: Math.round(p.intervalDays) });
  }
}

/** Importe redondeado para frases aproximadas: «unos 50 $». */
function about(amount: number, currency: string): string {
  return formatMoney(amount, currency, { whole: amount >= 20 });
}

const WEEKDAY_NAMES = ['los domingos', 'los lunes', 'los martes', 'los miércoles', 'los jueves', 'los viernes', 'los sábados'];

export interface TrendLine {
  /** Para la lista: único dentro del resumen. */
  id: string;
  icon: string;
  text: string;
  sub?: string;
  /** Fila del desglose que lo explica, si la hay. */
  open?: { dim: 'merchant' | 'category'; key: string; label: string };
}

/** El resumen en frases, de lo más útil a lo menos. */
export function describeTrends(s: TrendSummary, currency: string): TrendLine[] {
  const out: TrendLine[] = [];
  // las etiquetas de categoría ya vienen traducidas (dimensionKey)
  const name = (x: { label: string }) => x.label;
  const open = (x: { kind: string; key: string; label: string }): TrendLine['open'] =>
    x.kind === 'merchant' || x.kind === 'category' ? { dim: x.kind, key: x.key, label: x.label } : undefined;
  if (s.monthly) {
    out.push({
      id: 'monthly',
      icon: '📅',
      text: t('Gastas unos {x} al mes', { x: about(s.monthly.average, currency) }),
      sub: s.monthly.months > 1 ? t('Promedio de los últimos {n} meses', { n: s.monthly.months }) : t('Según el mes pasado'),
    });
  }
  for (const p of s.recurring) {
    out.push({
      id: `r:${p.kind}:${p.key}`,
      icon: p.icon || (p.fixedAmount ? '🔁' : '🔄'),
      text: p.fixedAmount
        ? t('Pagas {x} en {name} {when}', { x: formatMoney(p.amount, currency), name: name(p), when: cadenceText(p) })
        : t('Sueles gastar unos {x} en {name} {when}', { x: about(p.amount, currency), name: name(p), when: cadenceText(p) }),
      sub: t('{n} veces desde el {day} · próxima hacia el {next}', { n: p.occurrences, day: formatDay(p.first), next: formatDay(p.next) }),
      open: open(p),
    });
  }
  for (const h of s.habits) {
    out.push({
      id: `h:${h.kind}:${h.key}`,
      icon: h.icon || '🛒',
      text: t('Gastas unos {x} a la semana en {name}', { x: about(h.perWeek, currency), name: name(h) }),
      sub: t('Unas {n} veces por semana, en las últimas {w} semanas', { n: lang() === 'en' ? String(h.timesPerWeek) : String(h.timesPerWeek).replace('.', ','), w: h.weeks }),
      open: open(h),
    });
  }
  for (const c of s.changes) {
    const pct = Math.round(Math.abs(c.change) * 100);
    out.push({
      id: `c:${c.key}`,
      icon: c.change > 0 ? '📈' : '📉',
      text:
        c.change > 0
          ? t('Gastas más en {name}: {p} % más que antes', { name: c.label, p: pct })
          : t('Gastas menos en {name}: {p} % menos que antes', { name: c.label, p: pct }),
      sub: t('{x} al mes en los últimos {n} meses, frente a {y}', {
        x: about(c.recent, currency),
        y: about(c.before, currency),
        n: c.months,
      }),
      open: { dim: 'category', key: c.key, label: c.label },
    });
  }
  if (s.weekday) {
    out.push({
      id: 'weekday',
      icon: '🗓️',
      text: t('Gastas más {day}', { day: t(WEEKDAY_NAMES[s.weekday.weekday]) }),
      sub: t('{x} de media, frente a {y} un día cualquiera', { x: about(s.weekday.average, currency), y: about(s.weekday.overall, currency) }),
    });
  }
  return out;
}
