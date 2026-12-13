import { localDay, localTime } from './dates';
import type { Lookups } from './balances';
import type { Expense } from './types';

export const CSV_HEADERS = [
  'fecha', 'hora', 'nombre', 'importe', 'moneda', 'tipo_cambio', 'importe_base', 'moneda_base',
  'categoria', 'comercio', 'evento', 'pais', 'ciudad', 'latitud', 'longitud', 'nota', 'repartir_dias', 'fuera_del_promedio', 'origen', 'id',
];

export function csvCell(v: unknown): string {
  if (v == null) return '';
  const s = String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV con BOM UTF-8 para que Excel muestre bien los acentos. */
export function expensesToCsv(expenses: Expense[], l: Lookups): string {
  const lines = [CSV_HEADERS.join(',')];
  const sorted = expenses.filter((e) => !e.deleted_at).sort((a, b) => a.spent_at.localeCompare(b.spent_at));
  for (const e of sorted) {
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
        e.category_id ? l.categories.get(e.category_id)?.name : '',
        e.merchant_id ? l.merchants.get(e.merchant_id)?.name : '',
        e.event_id ? l.events.get(e.event_id)?.name : '',
        e.country,
        e.city,
        e.latitude,
        e.longitude,
        e.note,
        e.spread_days && e.spread_days > 1 ? e.spread_days : '',
        e.exclude_from_average ? 'sí' : '',
        e.source,
        e.id,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}
