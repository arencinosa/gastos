import type { OcrResult } from './receiptLayout';

/** En la web no hay lectores nativos: se usa Tesseract (ocr.ts). */
export const hasNativeOcr = () => false;
export const nativeRecognize = async (_uri: string): Promise<OcrResult | null> => null;
export const hasDocumentScanner = () => false;
export async function scanReceipt(): Promise<string | null> {
  throw new Error('scanner');
}
