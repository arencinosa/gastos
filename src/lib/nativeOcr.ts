import { requireOptionalNativeModule } from 'expo';
import { TurboModuleRegistry } from 'react-native';
import type { ScanDocumentOptions, ScanDocumentResponse } from 'react-native-document-scanner-plugin';
import { normalizeBox, type OcrResult } from './receiptLayout';

/**
 * Lectores nativos del teléfono, solo en el APK (y la app de iOS): el escáner
 * de documentos (ML Kit en Android, VisionKit en iOS) y el OCR del módulo
 * local modules/receipt-ocr (ML Kit en Android, Apple Vision en iOS). En Expo
 * Go no existen: se devuelve null y la app usa la cámara normal y Tesseract.
 */

interface RawOcr {
  width: number;
  height: number;
  lines: { text: string; left: number; top: number; right: number; bottom: number }[];
}

const ocrModule = requireOptionalNativeModule<{ recognize(uri: string): Promise<RawOcr> }>('ReceiptOcr');

/** ¿Hay OCR nativo en este teléfono? */
export const hasNativeOcr = () => ocrModule != null;

/** Texto de una imagen (archivo local) con la posición de cada línea. */
export async function nativeRecognize(uri: string): Promise<OcrResult | null> {
  if (!ocrModule) return null;
  const raw = await ocrModule.recognize(uri);
  const lines = raw.lines
    .filter((l) => l.text.trim())
    .map((l) => ({ text: l.text, box: normalizeBox(l, raw.width, raw.height) }));
  return { text: lines.map((l) => l.text).join('\n'), lines };
}

type Scanner = { scanDocument(options: ScanDocumentOptions): Promise<ScanDocumentResponse> };
// get (no getEnforcing): en Expo Go no está y no debe romper la app
const scanner = TurboModuleRegistry.get<Scanner & import('react-native').TurboModule>('DocumentScanner');

/** ¿Hay escáner de documentos? */
export const hasDocumentScanner = () => scanner != null;

/**
 * Abre el escáner: busca los bordes del recibo, corrige la perspectiva y
 * recorta. Devuelve la ruta de la imagen, null si se cancela, o lanza un
 * error si el escáner no está disponible en este teléfono.
 */
export async function scanReceipt(): Promise<string | null> {
  if (!scanner) throw new Error('scanner');
  const res = await scanner.scanDocument({ maxNumDocuments: 1, croppedImageQuality: 95, responseType: 'imageFilePath' as ScanDocumentOptions['responseType'] });
  if (res.status === 'cancel') return null;
  return res.scannedImages?.[0] ?? null;
}
