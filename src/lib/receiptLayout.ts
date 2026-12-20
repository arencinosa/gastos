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
  /** Palabras sueltas, si el lector las da (Tesseract): para ver si hay varios recibos. */
  words?: Box[];
}

/** Lo que sirve para buscar huecos entre recibos: las palabras si las hay; si no, las líneas. */
export const layoutBoxes = (r: OcrResult): Box[] => (r.words?.length ? r.words : r.lines.map((l) => l.box));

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

/** Franja vertical de la imagen (en fracciones del ancho) con un recibo. */
export interface Column {
  x0: number;
  x1: number;
}

/** Resolución del perfil horizontal: 200 franjas (0,5 % del ancho cada una). */
const BINS = 200;
/** Hueco mínimo entre dos recibos: 1,5 % del ancho. */
const MIN_GAP_BINS = 3;
/** Ancho mínimo de un recibo: 10 % del ancho. */
const MIN_COLUMN = 0.1;

/**
 * Recibos puestos uno al lado del otro en la misma foto o página escaneada.
 * Se mira cuánto texto hay en cada franja vertical de la imagen: entre dos
 * recibos queda un hueco sin texto de arriba abajo (o con alguna mota suelta).
 * `boxes` son palabras (mejor) o líneas, que no deben cruzar de un recibo a
 * otro: Tesseract junta en una línea los textos de recibos vecinos, así que
 * con él se usan sus palabras. Devuelve las franjas, o una sola si no hay huecos.
 */
export function findColumns(boxes: Box[]): Column[] {
  const used = boxes.filter((b) => b.w > 0 && b.w < 0.5 && b.h > 0);
  if (used.length < 10) return [{ x0: 0, x1: 1 }];
  const cov = new Array<number>(BINS).fill(0);
  for (const b of used) {
    const a = Math.max(0, Math.floor(b.x * BINS));
    const z = Math.min(BINS - 1, Math.floor((b.x + b.w) * BINS));
    for (let i = a; i <= z; i++) cov[i]++;
  }
  const filled = cov.filter((c) => c > 0).sort((p, q) => p - q);
  const median = filled[Math.floor(filled.length / 2)] ?? 0;
  // Un hueco es una racha de franjas con muy poco texto (motas o sombras que el
  // OCR lee como letras) en la que al menos MIN_GAP_BINS están casi vacías. Así
  // no se parte un recibo por el espacio entre los nombres y los importes.
  const low = (c: number) => c <= Math.max(1, median * 0.12);
  const empty = (c: number) => c <= Math.max(1, median * 0.05);
  const first = cov.findIndex((c) => !empty(c));
  const last = BINS - 1 - [...cov].reverse().findIndex((c) => !empty(c));
  if (first < 0) return [{ x0: 0, x1: 1 }];
  const columns: Column[] = [];
  let start = first;
  for (let i = first; i <= last; ) {
    if (!low(cov[i])) {
      i++;
      continue;
    }
    let j = i;
    let blank = 0;
    while (j <= last && low(cov[j])) {
      if (empty(cov[j])) blank++;
      j++;
    }
    if (blank >= MIN_GAP_BINS) {
      columns.push({ x0: start / BINS, x1: i / BINS });
      start = j;
    }
    i = j;
  }
  columns.push({ x0: start / BINS, x1: (last + 1) / BINS });
  // franjas demasiado estrechas (un sello, un número suelto): se unen a la vecina
  const out: Column[] = [];
  for (const c of columns) {
    const prev = out[out.length - 1];
    if (prev && (c.x1 - c.x0 < MIN_COLUMN || prev.x1 - prev.x0 < MIN_COLUMN)) prev.x1 = c.x1;
    else out.push({ ...c });
  }
  return out.length > 1 ? out : [{ x0: 0, x1: 1 }];
}

/**
 * Recuadro de un recibo dentro de su franja: de arriba abajo, lo que ocupa su
 * texto, con un margen. Para recortarlo de la imagen.
 */
export function columnBox(col: Column, boxes: Box[]): Box {
  const inside = boxes.filter((b) => b.x + b.w / 2 >= col.x0 && b.x + b.w / 2 <= col.x1);
  const top = inside.length ? Math.min(...inside.map((b) => b.y)) : 0;
  const bottom = inside.length ? Math.max(...inside.map((b) => b.y + b.h)) : 1;
  const mx = 0.01;
  const my = 0.015;
  const x = Math.max(0, col.x0 - mx);
  const y = Math.max(0, top - my);
  return { x, y, w: Math.min(1, col.x1 + mx) - x, h: Math.min(1, bottom + my) - y };
}
