import { localDay } from './dates';
import type { Expense } from './types';

/** Cómo se ordena y agrupa la lista de gastos. */
export type ListSort = 'date' | 'group' | 'event' | 'category' | 'amount';

export const LIST_SORTS: { key: ListSort; label: string }[] = [
  { key: 'date', label: 'Fecha' },
  { key: 'group', label: 'Grupo' },
  { key: 'event', label: 'Evento' },
  { key: 'category', label: 'Categoría' },
  { key: 'amount', label: 'Importe' },
];

export interface ListSection {
  key: string;
  /** Día (YYYY-MM-DD) en el orden por fecha; si no, el nombre ya preparado. */
  day?: string;
  title?: string;
  icon?: string | null;
  data: Expense[];
  /** Tu parte del total de la sección. */
  total: number;
  /** De ese total, lo que el banco aún tiene pendiente («en camino»). */
  pending: number;
}

/** Lo que hace falta saber de cada gasto para agruparlo (desde el almacén local). */
export interface SortLookups {
  group(id: string): { name: string } | undefined;
  event(id: string): { name: string; icon?: string | null; start_date: string; deleted_at: string | null } | undefined;
  category(e: Expense): { name: string; icon: string | null } | undefined;
  /** Tu parte del gasto, en la moneda principal (para los totales). */
  mine(e: Expense): number;
  /** Textos fijos, ya traducidos. */
  labels: { personal: string; noEvent: string; noCategory: string; byAmount: string };
}

const sum = (xs: Expense[], f: (e: Expense) => number) => Math.round(xs.reduce((s, e) => s + f(e), 0) * 100) / 100;
const pendingOf = (xs: Expense[], f: (e: Expense) => number) => sum(xs.filter((e) => e.pending), f);
const byDateDesc = (a: Expense, b: Expense) => b.spent_at.localeCompare(a.spent_at);
const size = (e: Expense) => Math.abs(e.amount_base ?? e.amount);

/**
 * Divide la lista en secciones. Dentro de cada sección los gastos van del más
 * reciente al más antiguo (por importe: del mayor al menor). Las secciones
 * «sin grupo / evento / categoría» van al final.
 */
export function buildSections(expenses: Expense[], sort: ListSort, l: SortLookups): ListSection[] {
  const sorted = [...expenses].sort(byDateDesc);
  if (sort === 'amount') {
    const data = [...expenses].sort((a, b) => size(b) - size(a) || byDateDesc(a, b));
    return data.length ? [{ key: 'amount', title: l.labels.byAmount, data, total: sum(data, l.mine), pending: pendingOf(data, l.mine) }] : [];
  }

  type Acc = { key: string; day?: string; title?: string; icon?: string | null; rank: number | string; data: Expense[] };
  const map = new Map<string, Acc>();
  const NONE = '\u0000none';
  for (const e of sorted) {
    let a: Omit<Acc, 'data'>;
    if (sort === 'date') {
      const day = localDay(e.spent_at);
      a = { key: day, day, rank: day };
    } else if (sort === 'group') {
      const g = e.group_id ? l.group(e.group_id) : undefined;
      a = g ? { key: e.group_id!, title: g.name, icon: '👥', rank: g.name.toLowerCase() } : { key: NONE, title: l.labels.personal, rank: '' };
    } else if (sort === 'event') {
      const ev = e.event_id ? l.event(e.event_id) : undefined;
      a = ev && !ev.deleted_at
        ? { key: e.event_id!, title: ev.name, icon: ev.icon ?? '🧳', rank: ev.start_date }
        : { key: NONE, title: l.labels.noEvent, rank: '' };
    } else {
      const c = l.category(e);
      a = c ? { key: `c:${c.name}`, title: c.name, icon: c.icon, rank: 0 } : { key: NONE, title: l.labels.noCategory, rank: 0 };
    }
    const cur = map.get(a.key);
    if (cur) cur.data.push(e);
    else map.set(a.key, { ...a, data: [e] });
  }

  const sections = [...map.values()].map((s) => ({ ...s, total: sum(s.data, l.mine), pending: pendingOf(s.data, l.mine) }));
  const none = sections.filter((s) => s.key === NONE);
  const rest = sections.filter((s) => s.key !== NONE);
  if (sort === 'date' || sort === 'event') rest.sort((a, b) => String(b.rank).localeCompare(String(a.rank)));
  else if (sort === 'group') rest.sort((a, b) => String(a.rank).localeCompare(String(b.rank)));
  else rest.sort((a, b) => b.total - a.total || a.title!.localeCompare(b.title!));
  return [...rest, ...none].map(({ key, day, title, icon, data, total, pending }) => ({ key, day, title, icon, data, total, pending }));
}
