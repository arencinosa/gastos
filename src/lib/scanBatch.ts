import { router } from 'expo-router';
import { openPdfPages, recognizeImage, usesNativeOcr } from './ocr';
import { cacheImage, dropCached, loadReceiptFile, pickReceiptFiles, type PickedReceipt, type ReceiptFile } from './receiptFiles';
import { findColumns, layoutBoxes } from './receiptLayout';

/**
 * Paso del formulario de un gasto a la importación en lote: si se eligen
 * varios recibos, o un PDF escaneado con varias páginas, se abre la pantalla
 * de recibos escaneados (app/scans.tsx) leyendo ya esos archivos. Con una
 * foto que trae varios recibos uno al lado del otro pasa lo mismo (lo decide
 * ReceiptCapture al leerla).
 */

let pending: ReceiptFile[] | null = null;

/** Abre la importación en lote con estos archivos (en lugar del formulario de un gasto). */
export function startScanBatch(files: ReceiptFile[]): void {
  pending = files;
  router.replace('/scans');
}

/** Para la pantalla del lote: los archivos que le pasaron, una sola vez. */
export function takeScanBatch(): ReceiptFile[] | null {
  const p = pending;
  pending = null;
  return p;
}

/**
 * ¿Un PDF trae varios recibos? Solo si es escaneado (sin texto propio, como
 * los del alimentador automático) y tiene más de una página, o una sola con
 * varios recibos uno al lado del otro. Un PDF con texto de varias páginas (una
 * factura larga recibida por correo) es un solo recibo.
 */
export async function isScannedBatch(base64: string): Promise<boolean> {
  const doc = await openPdfPages(base64);
  try {
    if (!doc.count) return false;
    const first = await doc.page(1, false);
    if (first.blank) return doc.count > 1;
    if (!first.scanned) return false;
    if (doc.count > 1) return true;
    if (!first.image) return false;
    const native = usesNativeOcr();
    const uri = native ? await cacheImage(first.image, 'escaneo-1.jpg') : '';
    try {
      return findColumns(layoutBoxes(await recognizeImage({ uri, base64: native ? null : first.image }))).length > 1;
    } finally {
      if (native) dropCached(uri);
    }
  } finally {
    void doc.close();
  }
}

/**
 * Elegir archivos de recibos: con uno, se devuelve leído para rellenar el
 * gasto; con varios (o un PDF escaneado de varias páginas), se pasa al lote y
 * se devuelve null.
 */
export async function pickReceiptsOrBatch(needsBase64: boolean): Promise<PickedReceipt | null> {
  const files = await pickReceiptFiles();
  if (!files.length) return null;
  if (files.length > 1) {
    startScanBatch(files);
    return null;
  }
  const picked = await loadReceiptFile(files[0], needsBase64);
  if (picked?.kind === 'pdf' && (await isScannedBatch(picked.base64).catch(() => false))) {
    startScanBatch(files);
    return null;
  }
  return picked;
}
