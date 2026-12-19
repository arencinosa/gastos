/**
 * Recibos que llegan desde el menú «Compartir» de Android (HP Smart, Canon
 * PRINT, la galería…): se ponen en cola y el formulario de gasto los lee uno
 * tras otro. Un PDF de varias páginas se separa al llegarle el turno: cada
 * página es un recibo. Aquí solo está la cola, sin nada de la interfaz.
 */

/** Archivo compartido, ya copiado por el sistema a la caché de la app. */
export interface SharedFile {
  uri: string;
  mime: string;
  name: string;
  size: number | null;
}

export type SharedItem =
  /** `whole`: un PDF que se lee entero, sin separar páginas. */
  | { kind: 'file'; file: SharedFile; whole?: boolean }
  /** Una página de un PDF de varias: imagen JPEG (base64) y texto, si el PDF lo trae. */
  | { kind: 'page'; file: SharedFile; page: number; pages: number; jpeg: string; text: string | null };

/** Lo que trae el menú Compartir (forma de expo-share-intent). */
export interface IncomingFile {
  path: string | null;
  mimeType: string | null;
  fileName: string | null;
  size: number | null;
}

/** Como mucho, tantos recibos de una vez (un PDF de 200 páginas no es una tanda de recibos). */
export const MAX_SHARED = 30;

export type SharedKind = 'image' | 'pdf';

/** ¿Es una imagen o un PDF? Si el tipo no llega, por la extensión. */
export function sharedKind(mime: string | null, name: string | null): SharedKind | null {
  const m = (mime ?? '').toLowerCase();
  const n = (name ?? '').toLowerCase();
  if (m === 'application/pdf' || (!m.startsWith('image/') && /\.pdf$/.test(n))) return 'pdf';
  if (m.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(n)) return 'image';
  return null;
}

let queue: SharedItem[] = [];
let taken = 0;
let total = 0;
let batch = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Avisa cuando llega una tanda nueva. */
export function subscribeShared(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Número de la tanda actual: cambia con cada «Compartir». */
export const sharedBatch = () => batch;

/**
 * Empieza una tanda con lo compartido: se quedan las imágenes y los PDF.
 * Devuelve cuántos archivos entraron.
 */
export function addSharedFiles(files: IncomingFile[]): number {
  const items: SharedItem[] = [];
  for (const f of files) {
    if (!f.path) continue;
    const kind = sharedKind(f.mimeType, f.fileName);
    if (!kind) continue;
    const mime = kind === 'pdf' ? 'application/pdf' : (f.mimeType ?? 'image/jpeg');
    items.push({ kind: 'file', file: { uri: f.path, mime, name: f.fileName ?? (kind === 'pdf' ? 'recibo.pdf' : 'recibo.jpg'), size: f.size } });
  }
  if (!items.length) return 0;
  queue = items.slice(0, MAX_SHARED);
  taken = 0;
  total = queue.length;
  batch++;
  notify();
  return queue.length;
}

/** Saca el siguiente recibo de la cola. */
export function nextShared(): SharedItem | null {
  const item = queue.shift() ?? null;
  if (item) taken++;
  return item;
}

let lastKey: string | null = null;
let lastTaken: { item: SharedItem; at: { index: number; total: number } } | null = null;

/**
 * El recibo de un formulario: el mismo para la misma clave (el formulario
 * puede montarse dos veces) y el siguiente de la cola para una clave nueva.
 */
export function sharedFor(key: string): { item: SharedItem; at: { index: number; total: number } } | null {
  if (key === lastKey) return lastTaken;
  lastKey = key;
  const item = nextShared();
  lastTaken = item ? { item, at: sharedProgress() } : null;
  return lastTaken;
}

/** ¿Quedan recibos por leer? */
export const hasMoreShared = () => queue.length > 0;

/** Qué recibo se está leyendo («2 de 5»). */
export function sharedProgress(): { index: number; total: number } {
  return { index: taken, total };
}

/**
 * Un PDF resultó tener varias páginas: la primera se lee ya y las demás pasan
 * al principio de la cola, por orden. Sin pasarse del máximo de la tanda.
 */
export function addPages(rest: Extract<SharedItem, { kind: 'page' }>[]): void {
  const room = Math.max(0, MAX_SHARED - total);
  const kept = rest.slice(0, room);
  queue = [...kept, ...queue];
  total += kept.length;
}

/** «Es un solo recibo»: se quitan de la cola las demás páginas de ese PDF. */
export function dropPagesOf(uri: string): void {
  const before = queue.length;
  queue = queue.filter((i) => !(i.kind === 'page' && i.file.uri === uri));
  total -= before - queue.length;
}

/** Termina la tanda (también para las pruebas). */
export function clearShared(): void {
  queue = [];
  taken = 0;
  total = 0;
}
