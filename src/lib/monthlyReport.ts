import { expandSpread } from './spread';
import { computeBalance, dailyAverage, filterExpenses, isIncome, scopeValue, type BalanceRow, type Lookups, type Scope } from './balances';
import { addDays, formatMonth, formatShortDay, localDay, localMonth } from './dates';
import { lang, t } from './i18n';
import { formatMoney, plural, round2 } from './money';
import type { Expense } from './types';

/**
 * Informe mensual: resumen del mes que acaba de terminar. Se calcula en el
 * dispositivo, porque el servidor no puede leer los gastos (cifrado de extremo
 * a extremo); se ofrece la primera vez que se abre la app en el mes siguiente.
 */
export interface MonthlyReport {
  month: string; // YYYY-MM
  from: string;
  to: string;
  total: number;
  count: number;
  income: number;
  /** Gastos sin tipo de cambio: no están en el total. */
  unconverted: number;
  dailyAvg: number;
  /** Días que cuenta el promedio (todo el mes, o los transcurridos si sigue en curso). */
  days: number;
  /** Total del mes anterior; null si no tuvo gastos. */
  prevTotal: number | null;
  /** Variación frente al mes anterior (0.1 = +10 %); null sin mes anterior. */
  change: number | null;
  categories: BalanceRow[];
  merchants: BalanceRow[];
  events: BalanceRow[];
  /** Gasto más grande del mes (tu parte). */
  biggest: { expense: Expense; value: number } | null;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${pad(last)}` };
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function buildMonthlyReport(
  expenses: Expense[],
  lookups: Lookups,
  month: string,
  scope: Scope,
  base: string,
  today = localDay(new Date()),
): MonthlyReport {
  const { from, to } = monthBounds(month);
  const valueOf = scopeValue(scope, base);
  const filter = { from, to, scope };
  const byCat = computeBalance(expenses, 'category', lookups, filter, valueOf);
  const byMerchant = computeBalance(expenses, 'merchant', lookups, filter, valueOf);
  const byEvent = computeBalance(expenses, 'event', lookups, filter, valueOf);
  const prev = monthBounds(shiftMonth(month, -1));
  const prevResult = computeBalance(expenses, 'category', lookups, { ...prev, scope }, valueOf);
  const prevTotal = prevResult.count ? prevResult.total : null;

  // el promedio cuenta hasta hoy si el mes sigue en curso
  const end = today < to ? today : to;
  const days = end < from ? 0 : Math.round((Date.parse(addDays(end, 1)) - Date.parse(from)) / 86_400_000);

  // un gasto repartido en varios días cuenta solo con la parte de este mes, como en el total
  const inMonth = new Map<string, number>();
  for (const part of filterExpenses(expandSpread(expenses), filter)) {
    if (isIncome(part, lookups)) continue;
    const v = valueOf(part);
    if (v != null) inMonth.set(part.id, (inMonth.get(part.id) ?? 0) + v);
  }
  const byId = new Map(expenses.map((e) => [e.id, e]));
  let biggest: MonthlyReport['biggest'] = null;
  for (const [id, v] of inMonth) {
    const e = byId.get(id);
    if (e && v > 0 && (!biggest || v > biggest.value)) biggest = { expense: e, value: round2(v) };
  }

  return {
    month,
    from,
    to,
    total: byCat.total,
    count: byCat.count,
    income: byCat.income,
    unconverted: byCat.unconverted,
    dailyAvg: dailyAverage(byCat, days),
    days,
    prevTotal,
    change: prevTotal && prevTotal > 0 ? (byCat.total - prevTotal) / prevTotal : null,
    categories: byCat.rows,
    merchants: byMerchant.rows.filter((r) => r.key !== ''),
    events: byEvent.rows.filter((r) => r.key !== ''),
    biggest,
  };
}

/**
 * Mes cuyo informe toca ofrecer hoy: el anterior, si aún no se ofreció y tuvo
 * movimientos. null si no hay ninguno pendiente.
 */
export function dueReportMonth(today: string, lastShown: string | null | undefined, hasActivity: (month: string) => boolean): string | null {
  const prev = shiftMonth(today.slice(0, 7), -1);
  if (lastShown && lastShown >= prev) return null;
  return hasActivity(prev) ? prev : null;
}

/** Si hubo algún gasto (no borrado) en el mes. */
export function monthHasExpenses(expenses: Expense[], month: string): boolean {
  return expenses.some((e) => !e.deleted_at && !e.transfer_to && localMonth(e.spent_at) === month);
}

/** El mes más reciente de los dos (para unir lo ya mostrado entre dispositivos). */
export function laterMonth(a: string | null | undefined, b: string | null | undefined): string | undefined {
  if (!a) return b ?? undefined;
  if (!b) return a;
  return a > b ? a : b;
}

/**
 * Informe en texto plano, para enviarlo por correo desde el propio
 * dispositivo (el servidor no puede leer los gastos, así que no lo envía él).
 */
export function reportText(r: MonthlyReport, base: string): { subject: string; body: string } {
  const money = (n: number) => formatMoney(n, base);
  const pct = (n: number) => `${Math.round(n * 100)}${lang() === 'en' ? '%' : ' %'}`;
  const lines = [t('Informe de {month}', { month: formatMonth(r.month) }), ''];
  lines.push(`${t('Gastado')}: ${money(r.total)} (${plural(r.count, 'gasto', 'gastos')})`);
  lines.push(`${t('Promedio diario')}: ${money(r.dailyAvg)}`);
  if (r.change != null && r.prevTotal != null)
    lines.push(`${t('Frente al mes anterior')}: ${r.change > 0 ? '+' : ''}${pct(r.change)} (${money(r.prevTotal)})`);
  if (r.income > 0) lines.push(`${t('Ingresos')}: ${money(r.income)}`);
  const list = (title: string, rows: MonthlyReport['categories'], max: number) => {
    if (!rows.length) return;
    lines.push('', title);
    for (const row of rows.slice(0, max))
      lines.push(`- ${row.icon ? row.icon + ' ' : ''}${row.label}: ${money(row.total)}${r.total > 0 ? ` (${pct(row.total / r.total)})` : ''}`);
  };
  list(t('Por categoría'), r.categories, 10);
  list(t('Comercios principales'), r.merchants, 5);
  list(t('Eventos'), r.events, 5);
  if (r.biggest) {
    const e = r.biggest.expense;
    const name = e.name || e.merchant_name || t('Gasto');
    lines.push('', `${t('Gasto más grande')}: ${name}, ${money(r.biggest.value)} (${formatShortDay(localDay(e.spent_at))})`);
  }
  if (r.unconverted) lines.push('', t('{n} gastos sin tipo de cambio no están en el total.', { n: r.unconverted }));
  lines.push('', t('Tus gastos personales y tu parte de los compartidos. Se calcula en este dispositivo.'));
  return { subject: t('Tu informe de {month}', { month: formatMonth(r.month) }), body: lines.join('\n') };
}

export interface ReportMonth {
  month: string;
  total: number;
  count: number;
  /** Variación frente al mes anterior; null si ese mes no tuvo gastos. */
  change: number | null;
}

/**
 * Histórico de informes: cada mes con gastos, del más reciente al más antiguo.
 * Se calcula al momento con los datos del dispositivo, así que siempre está
 * al día aunque se editen gastos antiguos.
 */
export function reportHistory(expenses: Expense[], lookups: Lookups, scope: Scope, base: string): ReportMonth[] {
  const rows = computeBalance(expenses, 'month', lookups, { scope }, scopeValue(scope, base)).rows;
  const byMonth = new Map(rows.map((r) => [r.key, r]));
  return rows.map((r) => {
    const prev = byMonth.get(shiftMonth(r.key, -1));
    return {
      month: r.key,
      total: r.total,
      count: r.count,
      change: prev && prev.total > 0 ? (r.total - prev.total) / prev.total : null,
    };
  });
}
