/** Datos que se pueden mostrar bajo el nombre de cada gasto en las listas. */
export type ListField = 'note' | 'place' | 'category' | 'merchant' | 'event' | 'time' | 'currency';

export const LIST_FIELD_LABELS: Record<ListField, string> = {
  note: 'Nota',
  place: 'Lugar',
  category: 'Categoría',
  merchant: 'Comercio',
  event: 'Evento',
  time: 'Hora',
  currency: 'Importe en otra moneda',
};

export const ALL_LIST_FIELDS: ListField[] = ['note', 'place', 'category', 'merchant', 'event', 'time', 'currency'];

/** Por defecto: nota, lugar y categoría primero; la hora, oculta. */
export const DEFAULT_LIST_FIELDS: ListField[] = ['note', 'place', 'category', 'merchant', 'event', 'currency'];

/** Orden completo para el editor: primero los visibles, luego los ocultos. */
export function listFieldOrder(visible: ListField[]): { field: ListField; on: boolean }[] {
  const on = visible.filter((f) => ALL_LIST_FIELDS.includes(f));
  return [...on.map((field) => ({ field, on: true })), ...ALL_LIST_FIELDS.filter((f) => !on.includes(f)).map((field) => ({ field, on: false }))];
}

export function moveField(visible: ListField[], field: ListField, dir: -1 | 1): ListField[] {
  const i = visible.indexOf(field);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= visible.length) return visible;
  const out = [...visible];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export function toggleField(visible: ListField[], field: ListField): ListField[] {
  return visible.includes(field) ? visible.filter((f) => f !== field) : [...visible, field];
}
