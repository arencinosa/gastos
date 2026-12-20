/**
 * Lectura de recibos escaneados en lote, en el dispositivo: cada archivo de la
 * carpeta del escáner (o adjunto de un correo) da uno o varios recibos. Un PDF
 * con varias páginas, como el que deja el alimentador automático, se lee
 * página a página: cada página es un recibo y las páginas en blanco (el dorso
 * al escanear a doble cara) se saltan.
 */
import { Platform } from 'react-native';
import { toB64 } from './crypto';
import { localDay } from './dates';
import { store } from './db';
import { openPdfPages, recognizeImage, recognizeText, usesNativeOcr, type OcrStage } from './ocr';
import { isBlankPage } from './receiptBatch';
import { cacheImage, cropImage, dropCached, loadReceiptFile, type ReceiptFile } from './receiptFiles';
import { columnBox, findColumns, layoutBoxes, linesToRows, type OcrResult } from './receiptLayout';
import { toReceiptFields, type ReceiptFields } from './receipts';
import { parseReceiptText } from './receiptText';

/** Un recibo leído del lote. */
export interface ScanRead {
  /** Archivo y página de donde sale. */
  fileName: string;
  page: number | null;
  /** Si en la imagen o página había varios recibos, cuál es (desde 1). */
  part?: number;
  /** Lo que se guarda con el gasto (cifrado). */
  file: { base64: string; mime: string } | null;
  /** null si no parece un recibo o no se pudo leer. */
  fields: ReceiptFields | null;
  note: string | null;
  error: string | null;
  /** Lo que leyó el lector, para verlo en la revisión («Ver el texto leído»). */
  text?: string;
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

function fieldsOf(
  text: string,
  opts: ScanOptions,
  hints: { from?: string | null; subject?: string | null; ocrLines?: OcrResult['lines'] } = {},
): ReceiptFields | null {
  const reading = parseReceiptText(text, {
    // igual que al leer un solo recibo: tus comercios y el tamaño de la letra
    knownMerchants: store.all('merchants').map((m) => ({ name: m.name, aliases: m.receipt_aliases })),
    ocrLines: hints.ocrLines,
    today: localDay(new Date()),
    baseCurrency: store.settings.baseCurrency,
    countryCode: opts.countryCode,
    from: hints.from ?? null,
    subject: hints.subject ?? null,
  });
  return reading.is_receipt ? toReceiptFields(reading, store.all('categories'), store.all('merchants')) : null;
}

/** Texto de lo leído: con el OCR nativo, las filas rehechas (etiqueta e importe juntos). */
const textOf = (r: OcrResult) => (usesNativeOcr() && r.lines.length ? linesToRows(r.lines) : r.text);

/**
 * Recibos de una imagen (foto o página escaneada). Si hay varios recibos uno
 * al lado del otro, se recorta cada uno y se lee por separado; solo se dan por
 * separados si al menos dos traen importe (si no, la imagen es un recibo).
 */
async function* imageReceipts(
  image: { uri: string; base64: string | null },
  stored: string,
  where: { fileName: string; page: number | null; note: string | null },
  opts: ScanOptions,
): AsyncGenerator<ScanRead> {
  const r = await recognizeImage(image, opts.onStage);
  const boxes = layoutBoxes(r);
  const columns = findColumns(boxes);
  if (columns.length > 1) {
    const parts: ScanRead[] = [];
    for (const [i, col] of columns.entries()) {
      if (opts.stopped?.()) return;
      try {
        const crop = await cropImage(image.base64 && !image.uri ? `data:image/jpeg;base64,${image.base64}` : image.uri, columnBox(col, boxes), !usesNativeOcr());
        const read = await recognizeImage(crop.ocr, opts.onStage);
        const text = textOf(read);
        if (Platform.OS !== 'web') dropCached(crop.ocr.uri);
        parts.push({
          ...where,
          part: i + 1,
          file: { base64: crop.stored, mime: 'image/jpeg' },
          fields: fieldsOf(text, opts, { ocrLines: read.lines }),
          error: null,
          text,
        });
      } catch {
        parts.length = 0;
        break;
      }
    }
    if (parts.filter((p) => p.fields?.amount != null).length >= 2) {
      yield* parts;
      return;
    }
  }
  const text = textOf(r);
  // página escaneada con algo de suciedad pero sin texto: el dorso de un recibo
  if (where.page != null && isBlankPage(text)) return;
  yield { ...where, file: { base64: stored, mime: 'image/jpeg' }, fields: fieldsOf(text, opts, { ocrLines: r.lines }), error: null, text };
}

/** Recibos de un PDF, uno por página. */
async function* pdfPages(base64: string, fileName: string, opts: ScanOptions, note: string | null): AsyncGenerator<ScanRead> {
  const native = usesNativeOcr();
  const doc = await openPdfPages(base64, opts.onStage);
  try {
    const count = Math.min(doc.count, MAX_PAGES);
    // un PDF de una página con texto se guarda tal cual (el original); si es
    // escaneado, se lee como una foto, por si trae varios recibos uno al lado del otro
    if (count === 1 && !(await doc.page(1, false, opts.onStage).then((p) => p.blank || p.scanned))) {
      const text = await recognizeText({ kind: 'pdf', base64 }, opts.onStage);
      yield { fileName, page: null, file: { base64, mime: 'application/pdf' }, fields: fieldsOf(text, opts), note, error: null, text };
      return;
    }
    for (let n = 1; n <= count; n++) {
      if (opts.stopped?.()) return;
      try {
        const page = await doc.page(n, false, opts.onStage);
        if (page.blank) continue;
        if (!page.scanned) {
          if (isBlankPage(page.text)) continue;
          yield { fileName, page: n, file: { base64: page.stored, mime: 'image/jpeg' }, fields: fieldsOf(page.text, opts), note, error: null, text: page.text };
          continue;
        }
        // página escaneada: se lee como una foto (y se ve si trae varios recibos)
        const image = page.image ?? '';
        const uri = native ? await cacheImage(image, `escaneo-${n}.jpg`) : '';
        try {
          for await (const r of imageReceipts({ uri, base64: native ? null : image }, page.stored, { fileName, page: n, note }, opts)) {
            yield r;
          }
        } finally {
          if (native) dropCached(uri);
        }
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
    yield* imageReceipts(picked.ocr, picked.base64, { fileName: f.name, page: null, note: null }, opts);
    return;
  }
  if (picked.kind === 'pdf') {
    if (opts.splitPages) yield* pdfPages(picked.base64, f.name, opts, null);
    else {
      const text = await recognizeText({ kind: 'pdf', base64: picked.base64 }, opts.onStage);
      yield { fileName: f.name, page: null, file: { base64: picked.base64, mime: 'application/pdf' }, fields: fieldsOf(text, opts), note: null, error: null, text };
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
