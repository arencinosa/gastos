import { localDay, localTime } from './dates';
import type { Lookups } from './balances';
import { memberName, myShareIn } from './splits';
import type { Expense, GroupInfo } from './types';

export const CSV_HEADERS = [
  'fecha', 'hora', 'nombre', 'importe', 'moneda', 'tipo_cambio', 'importe_base', 'moneda_base',
  'categoria', 'comercio', 'evento', 'pais', 'ciudad', 'latitud', 'longitud', 'nota', 'etiquetas', 'repartir_dias', 'fuera_del_promedio', 'origen',
  'grupo', 'pagado_por', 'mi_parte_base', 'id',
];

/**
 * Celda de CSV. Un texto que empieza por =, +, -, @ (o tabulador o retorno) se abre en Excel o Sheets como
 * fórmula: un nombre de gasto como «=HYPERLINK(...)», que puede venir de otro miembro del grupo, de un extracto o
 * de un recibo, se ejecutaría. Se le antepone un apóstrofo para que sea texto. Los números negativos no se tocan.
 */
export function csvCell(v: unknown): string {
  if (v == null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV con BOM UTF-8 para que Excel muestre bien los acentos. */
export function expensesToCsv(
  expenses: Expense[],
  l: Lookups,
  shared: { userId: string | null; groups: GroupInfo[] } = { userId: null, groups: [] },
): string {
  const lines = [CSV_HEADERS.join(',')];
  const sorted = expenses.filter((e) => !e.deleted_at && !e.transfer_to).sort((a, b) => a.spent_at.localeCompare(b.spent_at));
  for (const e of sorted) {
    const group = e.group_id ? shared.groups.find((g) => g.id === e.group_id) : undefined;
    const mine = group ? myShareIn(e, shared.userId, e.base_currency) : null;
    lines.push(
      [
        localDay(e.spent_at),
        localTime(e.spent_at),
        e.name,
        e.amount.toFixed(2),
        e.currency,
        e.fx_rate ?? '',
        e.amount_base != null ? e.amount_base.toFixed(2) : '',
        e.base_currency,
        (e.category_id ? l.categories.get(e.category_id)?.name : null) ?? e.category_snapshot?.name ?? '',
        (e.merchant_id ? l.merchants.get(e.merchant_id)?.name : null) ?? e.merchant_name ?? '',
        e.event_id ? l.events.get(e.event_id)?.name : '',
        e.country,
        e.city,
        e.latitude,
        e.longitude,
        e.note,
        (e.tags ?? []).join(' '),
        e.spread_days && e.spread_days > 1 ? e.spread_days : '',
        e.exclude_from_average ? 'sí' : '',
        e.source,
        group?.name ?? '',
        group ? memberName(group, e.paid_by) : '',
        group ? (mine != null ? mine.toFixed(2) : '') : e.amount_base != null ? e.amount_base.toFixed(2) : '',
        e.id,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}
