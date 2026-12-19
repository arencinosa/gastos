import { amountsIn, isTotalLabel } from './receiptText';

/**
 * Posición de lo leído en la foto del recibo. El OCR nativo (ML Kit / Apple
 * Vision) agrupa el texto en bloques, y en muchos recibos pone las etiquetas
 * en un bloque ("Subtotal / TPS / Total") y los importes en otro: leído tal
 * cual, cada importe queda lejos de su etiqueta. Aquí se rehacen las filas
 * por su altura en la foto, y se sacan los importes que se pueden tocar.
 */

/** Rectángulo en fracciones de la imagen (0 a 1), para no depender de su tamaño. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OcrLine {
  text: string;
  box: Box;
}

/** Texto y posición de cada línea, tal como lo devuelve el lector. */
export interface OcrResult {
  text: string;
  lines: OcrLine[];
}

/** Rectángulo en píxeles de una imagen de ancho × alto -> fracciones. */
export function normalizeBox(r: { left: number; top: number; right: number; bottom: number }, width: number, height: number): Box {
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const x = clamp(r.left / width);
  const y = clamp(r.top / height);
  return { x, y, w: clamp(r.right / width) - x, h: clamp(r.bottom / height) - y };
}

/**
 * Junta en una fila las líneas que están a la misma altura (de izquierda a
 * derecha) y devuelve el texto fila por fila, de arriba abajo.
 */
export function linesToRows(lines: OcrLine[]): string {
  const sorted = lines.filter((l) => l.text.trim() && l.box.h > 0).sort((a, b) => a.box.y + a.box.h / 2 - (b.box.y + b.box.h / 2));
  const rows: { cy: number; h: number; items: OcrLine[] }[] = [];
  for (const l of sorted) {
    const cy = l.box.y + l.box.h / 2;
    const row = rows[rows.length - 1];
    // misma fila si el centro cae dentro de la mitad de la altura de la fila
    if (row && Math.abs(cy - row.cy) <= Math.min(row.h, l.box.h) * 0.5 && !row.items.some((o) => overlapsX(o.box, l.box))) {
      row.items.push(l);
      row.cy = (row.cy * (row.items.length - 1) + cy) / row.items.length;
      row.h = Math.max(row.h, l.box.h);
    } else rows.push({ cy, h: l.box.h, items: [l] });
  }
  return rows.map((r) => r.items.sort((a, b) => a.box.x - b.box.x).map((l) => l.text.trim()).join('  ')).join('\n');
}

/** Dos líneas que se pisan en horizontal no son de la misma fila (son una debajo de otra). */
function overlapsX(a: Box, b: Box): boolean {
  const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  return overlap > Math.min(a.w, b.w) * 0.5;
}

/** Importe que se puede tocar en la foto para usarlo como total. */
export interface AmountSpot {
  value: number;
  box: Box;
}

/** Importes de la foto con su sitio (el último de cada línea), sin repetir el mismo sitio. */
export function amountSpots(lines: OcrLine[]): AmountSpot[] {
  const spots: AmountSpot[] = [];
  for (const l of lines) {
    const nums = amountsIn(l.text).map(Math.abs).filter((n) => n > 0);
    if (!nums.length) continue;
    spots.push({ value: nums[nums.length - 1], box: l.box });
  }
  return spots;
}

/**
 * El total que se dedujo (p. ej. subtotal + impuestos) como importe que se puede
 * tocar, si el lector no lo leyó en la foto: en muchos recibos va en blanco sobre
 * negro («**** TOTAL ███368,16») y el OCR se lo salta o lo lee mal. Se marca a la
 * derecha de la etiqueta del total; si no hay etiqueta, no se añade nada.
 */
export function withTotalSpot(spots: AmountSpot[], lines: OcrLine[], total: number | null | undefined): AmountSpot[] {
  if (total == null || !(total > 0)) return spots;
  const same = (n: number) => Math.abs(Math.abs(n) - total) <= 0.005;
  if (spots.some((s) => same(s.value))) return spots;
  // la última etiqueta del total (la de arriba suele ser la del ticket; la de abajo, la del pago)
  const label = [...lines].reverse().find((l) => isTotalLabel(l.text));
  if (!label) return spots;
  const misread = amountsIn(label.text).length > 0;
  const right = Math.min(1, Math.max(label.box.x + label.box.w + 0.15, ...spots.map((s) => s.box.x + s.box.w)));
  const x = label.box.x + label.box.w + 0.01;
  // si la línea ya traía un importe mal leído, ese sitio es el del total
  const box = misread || right - x < 0.05 ? label.box : { x, y: label.box.y, w: right - x, h: label.box.h };
  return [...spots.filter((s) => s.box !== label.box), { value: total, box }];
}
