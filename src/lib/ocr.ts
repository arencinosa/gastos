import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { toB64 } from './crypto';
import { t } from './i18n';
import { hasNativeOcr, nativeRecognize } from './nativeOcr';
import { OCR_ENGINE_HTML } from './ocrEngine';
import type { Box, OcrLine, OcrResult } from './receiptLayout';

/**
 * Lectura de texto de recibos en el dispositivo. En el APK (y la app de iOS)
 * las fotos se leen con el OCR nativo del teléfono (nativeOcr.ts). Si no lo
 * hay (web, Expo Go) y para los PDF, la página de ocrEngine.ts
 * corre en una WebView oculta (móvil, la monta OcrHost) o en un iframe oculto
 * (web); aquí se le mandan los archivos y se esperan las respuestas.
 */

export type OcrStage = 'load' | 'ocr' | 'pdf';

/** Respuesta de la página del OCR. */
interface Reply {
  ready?: boolean;
  ok?: boolean;
  id?: string;
  text?: string;
  lines?: OcrLine[];
  error?: string;
  progress?: OcrStage;
  [k: string]: unknown;
  pages?: PdfPage[];
  total?: number;
}

/** Una página de un PDF: su texto (si el PDF lo trae) y la página dibujada en JPEG. */
export interface PdfPage {
  text: string | null;
  jpeg: string;
  width: number;
  height: number;
}

interface Pending {
  resolve: (r: Reply) => void;
  reject: (e: Error) => void;
  onProgress?: (s: OcrStage) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, Pending>();
let transport: ((msg: string) => void) | null = null;
let ready: Promise<void> | null = null;
let markReady: (() => void) | null = null;
let failReady: ((e: Error) => void) | null = null;
let wanted = false;
const listeners = new Set<() => void>();
let seq = 0;

/** La primera vez se descargan el programa y los idiomas (unos 6 MB): se da tiempo de sobra. */
const TIMEOUT_MS = 180_000;

/** ¿Hay que montar la WebView del OCR? (solo móvil) */
export const ocrWanted = () => wanted;
export function subscribeOcr(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Para OcrHost: cómo mandar mensajes a la WebView. */
export function setOcrTransport(t: ((msg: string) => void) | null): void {
  transport = t;
}

/** Para OcrHost o el iframe: respuesta de la página del OCR. */
export function onOcrMessage(data: unknown): void {
  const m = (typeof data === 'string' ? safeParse(data) : data) as Reply | null;
  if (!m) return;
  if (m.ready) {
    if (m.ok) markReady?.();
    else failReady?.(new Error(t('No se pudo cargar el lector de recibos. Revisa tu conexión (la primera vez se descarga).')));
    return;
  }
  const p = m.id ? pending.get(m.id) : undefined;
  if (!p) return;
  if (m.progress) return p.onProgress?.(m.progress);
  clearTimeout(p.timer);
  pending.delete(m.id!);
  if (m.error) p.reject(new Error(m.error));
  else p.resolve(m);
}

/** Si la WebView o el iframe se cae, se vuelve a montar en la siguiente lectura. */
export function resetOcr(): void {
  ready = null;
  transport = null;
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function ensureHost(): Promise<void> {
  if (ready) return ready;
  ready = new Promise<void>((resolve, reject) => {
    markReady = resolve;
    failReady = reject;
  });
  const r = ready;
  r.catch(() => {
    if (ready === r) ready = null;
  });
  if (Platform.OS === 'web') {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;width:1px;height:1px;left:-10px;top:-10px;border:0;opacity:0;';
    iframe.srcdoc = OCR_ENGINE_HTML;
    window.addEventListener('message', (e) => {
      if (e.source === iframe.contentWindow && e.data?.__ocrReply) onOcrMessage(e.data);
    });
    document.body.appendChild(iframe);
    transport = (msg) => iframe.contentWindow?.postMessage({ __ocr: true, ...JSON.parse(msg) }, '*');
  } else {
    wanted = true;
    listeners.forEach((l) => l());
  }
  // si la página no llega a cargar (sin conexión la primera vez)
  setTimeout(() => failReady?.(new Error(t('El lector de recibos no respondió. Revisa tu conexión e inténtalo de nuevo.'))), 60_000);
  return r;
}

/** Pasa una foto (JPEG en base64) o un PDF por la página del OCR (Tesseract y pdf.js). */
async function recognizeInPage(input: { kind: 'image' | 'pdf'; base64: string }, onProgress?: (s: OcrStage) => void): Promise<OcrResult> {
  const m = await askPage(input, onProgress);
  return { text: m.text ?? '', lines: Array.isArray(m.lines) ? m.lines : [], words: Array.isArray(m.words) ? (m.words as Box[]) : undefined };
}

/** Separa un PDF en páginas (como mucho `max`), cada una con su texto y su imagen. */
export async function pdfPages(base64: string, max: number, onProgress?: (s: OcrStage) => void): Promise<{ pages: PdfPage[]; total: number }> {
  const m = await askPage({ kind: 'pdfPages', base64, max }, onProgress);
  const pages = Array.isArray(m.pages) ? m.pages : [];
  return { pages, total: m.total ?? pages.length };
}

/** Manda un mensaje a la página del OCR y espera su respuesta. */
async function askPage(msg: Record<string, unknown>, onProgress?: (s: OcrStage) => void): Promise<Reply> {
  await ensureHost();
  if (!transport) throw new Error(t('El lector de recibos no está listo. Inténtalo de nuevo.'));
  const id = `ocr${++seq}`;
  return new Promise<Reply>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(t('La lectura tardó demasiado. Inténtalo de nuevo.')));
    }, TIMEOUT_MS);
    pending.set(id, { resolve, reject, onProgress, timer });
    transport!(JSON.stringify({ id, ...msg }));
  });
}

/** Texto de un PDF (o de sus páginas escaneadas), leído en el dispositivo. */
export async function recognizeText(input: { kind: 'image' | 'pdf'; base64: string }, onProgress?: (s: OcrStage) => void): Promise<string> {
  return (await recognizeInPage(input, onProgress)).text;
}

/** ¿Las fotos se leen con el OCR nativo? Si no, hace falta mandarlas en base64. */
export const usesNativeOcr = () => Platform.OS !== 'web' && hasNativeOcr();

/** Texto de una foto, con el sitio de cada línea: OCR nativo si lo hay; si no, Tesseract. */
export async function recognizeImage(image: { uri: string; base64: string | null }, onProgress?: (s: OcrStage) => void): Promise<OcrResult> {
  if (usesNativeOcr()) {
    onProgress?.('ocr');
    try {
      const r = await nativeRecognize(image.uri);
      if (r) return r;
    } catch {
      // p. ej. Google Play Services aún no bajó el modelo: se lee con Tesseract
    }
  }
  const base64 = image.base64 ?? toB64(await new File(image.uri).bytes());
  return recognizeInPage({ kind: 'image', base64 }, onProgress);
}

/** Una página de un PDF escaneado, recortada a lo que tiene tinta. */
export type ScanPage =
  | { blank: true }
  | {
      blank?: false;
      /** Texto de la página: el del PDF o el del OCR (vacío si falta pasarle el OCR nativo). */
      text: string;
      /** Página escaneada (sin texto propio): hace falta OCR. */
      scanned: boolean;
      /** Imagen para leer (hasta 2400 px), solo si aún no se leyó. */
      image: string | null;
      width: number;
      height: number;
      /** Copia más pequeña que se guarda con el gasto. */
      stored: string;
    };

/**
 * Abre un PDF con varias páginas (un recibo por página, como los lotes del
 * alimentador automático) para leerlo página a página. Con `ocr`, las páginas
 * escaneadas se leen con Tesseract en la página; sin él, se devuelve la imagen
 * para pasarla por el OCR nativo del teléfono.
 */
export async function openPdfPages(base64: string, onProgress?: (s: OcrStage) => void) {
  const opened = await askPage({ kind: 'pdfOpen', base64 }, onProgress);
  const doc = String(opened.doc);
  const count = Number(opened.count) || 0;
  return {
    count,
    page: async (n: number, ocr: boolean, progress?: (s: OcrStage) => void): Promise<ScanPage> => {
      const m = await askPage({ kind: 'pdfPage', doc, page: n, ocr }, progress);
      if (m.blank) return { blank: true };
      return {
        text: m.text ?? '',
        scanned: !!m.scanned,
        image: typeof m.image === 'string' ? m.image : null,
        width: Number(m.width) || 0,
        height: Number(m.height) || 0,
        stored: String(m.stored ?? ''),
      };
    },
    close: () => askPage({ kind: 'pdfClose', doc }).then(() => undefined, () => undefined),
  };
}
