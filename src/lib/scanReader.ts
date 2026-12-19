/**
 * Lectura de recibos escaneados en lote, en el dispositivo: cada archivo de la
 * carpeta del escáner (o adjunto de un correo) da uno o varios recibos. Un PDF
 * con varias páginas, como el que deja el alimentador automático, se lee
 * página a página: cada página es un recibo y las páginas en blanco (el dorso
 * al escanear a doble cara) se saltan.
 */
import { toB64 } from './crypto';
import { localDay } from './dates';
import { store } from './db';
import { openPdfPages, recognizeImage, recognizeText, usesNativeOcr, type OcrStage } from './ocr';
import { isBlankPage } from './receiptBatch';
import { cacheImage, dropCached, loadReceiptFile, type ReceiptFile } from './receiptFiles';
import { linesToRows } from './receiptLayout';
import { toReceiptFields, type ReceiptFields } from './receipts';
import { parseReceiptText } from './receiptText';

/** Un recibo leído del lote. */
export interface ScanRead {
  /** Archivo y página de donde sale. */
  fileName: string;
  page: number | null;
  /** Lo que se guarda con el gasto (cifrado). */
  file: { base64: string; mime: string } | null;
  /** null si no parece un recibo o no se pudo leer. */
  fields: ReceiptFields | null;
  note: string | null;
  error: string | null;
}

export interface ScanOptions {
  /** Un recibo por página en los PDF de varias páginas (si no, el PDF entero es un recibo). */
  splitPages: boolean;
  countryCode?: string | null;
  onStage?: (s: OcrStage) => void;
  /** Se paró la importación: no se leen más páginas. */
  stopped?: () => boolean;
}

/** Más páginas no caben en un lote razonable (y la memoria del móvil lo agradece). */
export const MAX_PAGES = 100;

const utf8ToB64 = (s: string) => toB64(new TextEncoder().encode(s));

function fieldsOf(text: string, opts: ScanOptions, hints: { from?: string | null; subject?: string | null } = {}): ReceiptFields | null {
  const reading = parseReceiptText(text, {
    today: localDay(new Date()),
    baseCurrency: store.settings.baseCurrency,
    countryCode: opts.countryCode,
    from: hints.from ?? null,
    subject: hints.subject ?? null,
  });
  return reading.is_receipt ? toReceiptFields(reading, store.all('categories'), store.all('merchants')) : null;
}

/** Texto de una imagen: OCR nativo con las filas rehechas, o Tesseract. */
async function imageText(image: { uri: string; base64: string | null }, onStage?: (s: OcrStage) => void): Promise<string> {
  const r = await recognizeImage(image, onStage);
  return usesNativeOcr() && r.lines.length ? linesToRows(r.lines) : r.text;
}

/** Recibos de un PDF, uno por página. */
async function* pdfPages(base64: string, fileName: string, opts: ScanOptions, note: string | null): AsyncGenerator<ScanRead> {
  const native = usesNativeOcr();
  const doc = await openPdfPages(base64, opts.onStage);
  try {
    const count = Math.min(doc.count, MAX_PAGES);
    // un PDF de una página se guarda tal cual (el original, con su texto)
    if (count === 1) {
      const text = await recognizeText({ kind: 'pdf', base64 }, opts.onStage);
      yield { fileName, page: null, file: { base64, mime: 'application/pdf' }, fields: fieldsOf(text, opts), note, error: null };
      return;
    }
    for (let n = 1; n <= count; n++) {
      if (opts.stopped?.()) return;
      try {
        const page = await doc.page(n, !native, opts.onStage);
        if (page.blank) continue;
        let text = page.text;
        if (page.scanned && native && page.image) {
          const uri = await cacheImage(page.image, `escaneo-${n}.jpg`);
          try {
            text = await imageText({ uri, base64: page.image }, opts.onStage);
          } finally {
            dropCached(uri);
          }
        }
        if (isBlankPage(text)) continue;
        yield { fileName, page: n, file: { base64: page.stored, mime: 'image/jpeg' }, fields: fieldsOf(text, opts), note, error: null };
      } catch (e) {
        yield { fileName, page: n, file: null, fields: null, note, error: e instanceof Error ? e.message : String(e) };
      }
    }
  } finally {
    void doc.close();
  }
}

/** Todos los recibos de un archivo: uno (foto, PDF entero o correo) o uno por página. */
export async function* readScanFile(f: ReceiptFile, opts: ScanOptions): AsyncGenerator<ScanRead> {
  const native = usesNativeOcr();
  const picked = await loadReceiptFile(f, !native);
  if (!picked) return;
  if (picked.kind === 'image') {
    const text = await imageText(picked.ocr, opts.onStage);
    yield { fileName: f.name, page: null, file: { base64: picked.base64, mime: picked.mime }, fields: fieldsOf(text, opts), note: null, error: null };
    return;
  }
  if (picked.kind === 'pdf') {
    if (opts.splitPages) yield* pdfPages(picked.base64, f.name, opts, null);
    else {
      const text = await recognizeText({ kind: 'pdf', base64: picked.base64 }, opts.onStage);
      yield { fileName: f.name, page: null, file: { base64: picked.base64, mime: 'application/pdf' }, fields: fieldsOf(text, opts), note: null, error: null };
    }
    return;
  }
  // Correo (p. ej. el que manda la impresora con «Escanear a correo»): sus PDF, o su texto.
  const { email } = picked;
  if (email.pdfs.length) {
    for (const pdf of email.pdfs) {
      if (opts.stopped?.()) return;
      if (opts.splitPages) yield* pdfPages(pdf.base64, f.name, opts, email.subject);
      else {
        const text = await recognizeText({ kind: 'pdf', base64: pdf.base64 }, opts.onStage);
        yield {
          fileName: f.name,
          page: null,
          file: { base64: pdf.base64, mime: 'application/pdf' },
          fields: fieldsOf([email.text, text, email.date ?? ''].join('\n\n'), opts, email),
          note: email.subject,
          error: null,
        };
      }
    }
    return;
  }
  const head = [email.from && `De: ${email.from}`, email.subject && `Asunto: ${email.subject}`, email.date && `Fecha: ${email.date}`]
    .filter(Boolean)
    .join('\n');
  yield {
    fileName: f.name,
    page: null,
    file: { base64: utf8ToB64(`${head}\n\n${email.text}`.trim()), mime: 'text/plain' },
    fields: fieldsOf([email.text, email.date ?? ''].join('\n\n'), opts, email),
    note: email.subject,
    error: null,
  };
}
