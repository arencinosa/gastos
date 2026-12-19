import { amountsIn } from './receiptText';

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
 * Rectángulo que ocupa el texto leído, con un margen. Sirve para recortar un
 * recibo pequeño en una página escaneada entera. Null si no hay texto.
 */
export function textBounds(lines: OcrLine[], margin = 0.03): Box | null {
  const boxes = lines.filter((l) => l.text.trim().length > 1 && l.box.w > 0 && l.box.h > 0).map((l) => l.box);
  if (!boxes.length) return null;
  const x0 = Math.max(0, Math.min(...boxes.map((b) => b.x)) - margin);
  const y0 = Math.max(0, Math.min(...boxes.map((b) => b.y)) - margin);
  const x1 = Math.min(1, Math.max(...boxes.map((b) => b.x + b.w)) + margin);
  const y1 = Math.min(1, Math.max(...boxes.map((b) => b.y + b.h)) + margin);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Un rectángulo de la imagen entera, en fracciones del recorte `frame`. */
export function inFrame(box: Box, frame: Box): Box {
  return { x: (box.x - frame.x) / frame.w, y: (box.y - frame.y) / frame.h, w: box.w / frame.w, h: box.h / frame.h };
}
