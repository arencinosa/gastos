import { dimensionKey, isIncome, scopeValue, type Lookups, type Scope } from './balances';
import { localDay } from './dates';
import { store } from './db';
import { round2 } from './money';
import { actualByMonth, buildHistory, endOfMonthAfter, project, type History } from './projection';

export interface KeyInfo {
  label: string;
  icon?: string | null;
  color?: string | null;
}

/** Historial personal (tus gastos y tu parte de los compartidos) en tu moneda, por categoría. */
export function personalHistory(): { history: History; lookups: Lookups; labels: Map<string, KeyInfo>; base: string } {
  const base = store.settings.baseCurrency;
  const lookups: Lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
  const scope: Scope = { kind: 'me', userId: store.settings.userId };
  const labels = new Map<string, KeyInfo>();
  const history = buildHistory(
    store.all('expenses'),
    scopeValue(scope, base),
    (e) => {
      const k = dimensionKey(e, 'category', lookups);
      if (!labels.has(k.key)) labels.set(k.key, k);
      return k.key;
    },
    (e) => isIncome(e, lookups),
  );
  return { history, lookups, labels, base };
}

/** Lo previsto al cerrar el mes en curso (lo gastado más lo que falta), con el patrón mensual o, si no, el semanal. */
export function monthEndForecast(history: History, today = localDay(new Date())) {
  const end = endOfMonthAfter(today, 0);
  const p = project(history, 'month', today, end) ?? project(history, 'week', today, end);
  if (!p) return null;
  const month = today.slice(0, 7);
  const spent = actualByMonth(history, month, month).get(month) ?? 0;
  return { spent, rest: p.total, total: round2(spent + p.total), reference: p.reference };
}
