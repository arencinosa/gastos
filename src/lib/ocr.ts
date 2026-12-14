import { Platform } from 'react-native';
import { t } from './i18n';
import { OCR_ENGINE_HTML } from './ocrEngine';

/**
 * Lectura de texto de recibos en el dispositivo. La página de ocrEngine.ts
 * corre en una WebView oculta (móvil, la monta OcrHost) o en un iframe oculto
 * (web); aquí se le mandan los archivos y se esperan las respuestas.
 */

export type OcrStage = 'load' | 'ocr' | 'pdf';

interface Pending {
  resolve: (text: string) => void;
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
  const m = (typeof data === 'string' ? safeParse(data) : data) as
    | { ready?: boolean; ok?: boolean; id?: string; text?: string; error?: string; progress?: OcrStage }
    | null;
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
  else p.resolve(m.text ?? '');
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

/** Texto de una foto (JPEG en base64) o de un PDF, leído en el dispositivo. */
export async function recognizeText(
  input: { kind: 'image' | 'pdf'; base64: string },
  onProgress?: (s: OcrStage) => void,
): Promise<string> {
  await ensureHost();
  if (!transport) throw new Error(t('El lector de recibos no está listo. Inténtalo de nuevo.'));
  const id = `ocr${++seq}`;
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(t('La lectura tardó demasiado. Inténtalo de nuevo.')));
    }, TIMEOUT_MS);
    pending.set(id, { resolve, reject, onProgress, timer });
    transport!(JSON.stringify({ id, kind: input.kind, base64: input.base64 }));
  });
}
