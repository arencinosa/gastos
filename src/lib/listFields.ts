/** Datos que se pueden mostrar bajo el nombre de cada gasto en las listas. */
export type ListField =
  | 'group'
  | 'paidBy'
  | 'myShare'
  | 'spread'
  | 'noAverage'
  | 'note'
  | 'tags'
  | 'place'
  | 'category'
  | 'merchant'
  | 'event'
  | 'time'
  | 'currency';

/** Nombre de cada dato en Ajustes (los que se muestran como ícono llevan el ícono al lado, ver LIST_FIELD_ICONS). */
export const LIST_FIELD_LABELS: Record<ListField, string> = {
  group: 'Grupo',
  paidBy: 'Quién pagó',
  myShare: 'Tu parte',
  spread: 'Días repartidos',
  noAverage: 'Fuera del promedio diario',
  note: 'Nota',
  tags: 'Etiquetas',
  place: 'Lugar',
  category: 'Categoría',
  merchant: 'Comercio',
  event: 'Evento',
  time: 'Hora',
  currency: 'Importe en otra moneda',
};

/** Datos que solo tienen los gastos compartidos en un grupo. */
export const GROUP_FIELDS: ListField[] = ['group', 'paidBy', 'myShare'];

export const ALL_LIST_FIELDS: ListField[] = [
  'group',
  'paidBy',
  'myShare',
  'spread',
  'noAverage',
  'note',
  'tags',
  'place',
  'category',
  'merchant',
  'event',
  'time',
  'currency',
];

/** Por defecto: los datos del grupo y los íconos primero, luego nota, lugar y categoría; la hora, oculta. */
export const DEFAULT_LIST_FIELDS: ListField[] = ALL_LIST_FIELDS.filter((f) => f !== 'time');

/**
 * Versión de la lista de datos. En la 1 los datos del grupo y los íconos
 * de días repartidos y fuera del promedio se mostraban siempre, fuera de la lista; en la 2 no había etiquetas.
 */
export const LIST_FIELDS_VERSION = 3;
const ADDED_IN_V2: ListField[] = ['group', 'paidBy', 'myShare', 'spread', 'noAverage'];

/**
 * Lista que se aplica: la guardada o la de por defecto. A las guardadas con una
 * versión anterior se les añaden los datos nuevos: los del grupo delante y las
 * etiquetas tras la nota (o al final).
 */
export function effectiveListFields(saved: ListField[] | undefined, version: number | undefined): ListField[] {
  if (!saved) return DEFAULT_LIST_FIELDS;
  let out = saved.filter((f) => ALL_LIST_FIELDS.includes(f));
  const v = version ?? 1;
  if (v >= LIST_FIELDS_VERSION) return out;
  if (v < 2) out = [...ADDED_IN_V2.filter((f) => !out.includes(f)), ...out];
  if (!out.includes('tags')) {
    const i = out.indexOf('note');
    out = i < 0 ? [...out, 'tags'] : [...out.slice(0, i + 1), 'tags', ...out.slice(i + 1)];
  }
  return out;
}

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

/**
 * La nota de un movimiento importado del banco suele ser su descripción tal
 * cual («IDP PURCHASE - 5521 TIM HORTONS #1234»). En la lista no aporta y
 * ocupa dos líneas, así que solo se ve en el detalle del gasto. Se reconoce
 * porque va casi toda en mayúsculas o lleva números de tienda o de tarjeta
 * (4 cifras seguidas o más). Una nota escrita a mano sí se muestra.
 */
export function isBankDescriptor(e: { source?: string | null; note?: string | null }): boolean {
  if (e.source !== 'bank' || !e.note) return false;
  const letters = e.note.replace(/[^\p{L}]/gu, '');
  if (/\d{4,}/.test(e.note)) return true;
  if (letters.length < 3) return false;
  const upper = letters.replace(/[^\p{Lu}]/gu, '').length;
  return upper / letters.length >= 0.7;
}
