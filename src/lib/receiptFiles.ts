import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { toB64 } from './crypto';
import { t } from './i18n';
import { scanReceipt } from './nativeOcr';
import type { ScannedPage } from './networkScanner';
import type { Box } from './receiptLayout';
import { pdfPages, type OcrStage } from './ocr';
import { decodeText, looksLikeEmail, parseEmail, type ParsedEmail } from './receipts';
import { addPages, MAX_SHARED, type SharedItem } from './sharedReceipts';

/** Archivo de recibo elegido por el usuario, listo para leer y guardar. */
export type PickedReceipt =
  | {
      kind: 'image';
      /** Copia reducida que se guarda con el gasto. */
      base64: string;
      mime: 'image/jpeg';
      /** Copia grande para leer: archivo (OCR nativo) y base64 (Tesseract). */
      ocr: { uri: string; base64: string | null; width: number; height: number };
      /** Página entera de un escáner: el recibo ocupa solo una parte y se recorta tras leerla. */
      fromScanner?: boolean;
      /** Página de un PDF que ya trae su texto: se usa en vez del OCR. */
      text?: string | null;
      /** Página de un PDF de varias que llegó por Compartir. */
      page?: { page: number; pages: number; pdfUri: string };
    }
  | { kind: 'pdf'; base64: string; mime: 'application/pdf'; name: string }
  | { kind: 'email'; email: ParsedEmail; name: string };

/** Límite de tamaño de los archivos de recibos. */
const MAX_BYTES = 20 * 1024 * 1024;

/** Lado mayor de la imagen que se lee: la letra de los recibos es pequeña. */
const OCR_MAX_SIDE = 2400;
/** Ancho de la copia que se guarda con el gasto. */
const STORED_WIDTH = 1600;

/**
 * Deja la foto derecha (sin girar por EXIF) y con buena resolución para leerla,
 * y aparte una copia más pequeña para guardarla. Antes se leía la copia
 * pequeña y se volvía a reducir dentro del lector: un recibo lejano o una foto
 * apaisada se quedaban con muy pocos píxeles de letra.
 */
async function prepareImage(uri: string, needsBase64: boolean): Promise<Extract<PickedReceipt, { kind: 'image' }> | null> {
  const loaded = await ImageManipulator.manipulate(uri, { maxWidth: OCR_MAX_SIDE * 2, maxHeight: OCR_MAX_SIDE * 2 }).renderAsync();
  const { width, height } = loaded;
  const ocrCtx = ImageManipulator.manipulate(loaded);
  if (Math.max(width, height) > OCR_MAX_SIDE) ocrCtx.resize(width >= height ? { width: OCR_MAX_SIDE } : { height: OCR_MAX_SIDE });
  const ocrImage = await ocrCtx.renderAsync();
  const ocr = await ocrImage.saveAsync({ compress: 0.9, format: SaveFormat.JPEG, base64: needsBase64 });
  const storeCtx = ImageManipulator.manipulate(ocrImage);
  if (ocrImage.width > STORED_WIDTH) storeCtx.resize({ width: STORED_WIDTH });
  const stored = await (await storeCtx.renderAsync()).saveAsync({ compress: 0.75, format: SaveFormat.JPEG, base64: true });
  if (!stored.base64) return null;
  return { kind: 'image', base64: stored.base64, mime: 'image/jpeg', ocr: { uri: ocr.uri, base64: ocr.base64 ?? null, width: ocrImage.width, height: ocrImage.height } };
}

/**
 * Foto del recibo. Con la cámara se usa el escáner de documentos si el
 * teléfono lo tiene (recorta y endereza el recibo); si no, la cámara normal.
 * `needsBase64`: el lector es Tesseract (web o Expo Go) y no lee archivos.
 */
export async function pickReceiptImage(source: 'camera' | 'library', needsBase64 = true): Promise<PickedReceipt | null> {
  if (source === 'camera' && Platform.OS !== 'web') {
    let scanned: string | null | undefined;
    try {
      scanned = await scanReceipt();
    } catch {
      scanned = undefined; // sin escáner (Expo Go, o el teléfono no lo admite): cámara normal
    }
    if (scanned === null) return null;
    if (scanned) return prepareImage(scanned.startsWith('/') ? `file://${scanned}` : scanned, needsBase64);
  }
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted && Platform.OS !== 'web') throw new Error(t('Sin permiso para usar la cámara.'));
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted && Platform.OS !== 'web') throw new Error(t('Sin permiso para ver tus fotos.'));
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  return prepareImage(res.assets[0].uri, needsBase64);
}

/** Lo escaneado en un escáner de la red, listo para leer como una foto o un PDF. */
export async function pickScannedPage(page: ScannedPage, needsBase64 = true): Promise<PickedReceipt | null> {
  if (page.mime === 'application/pdf') {
    const bytes = await new File(page.uri).bytes();
    if (bytes.length > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 20 MB).'));
    return { kind: 'pdf', base64: toB64(bytes), mime: 'application/pdf', name: 'escaneo.pdf' };
  }
  const picked = await prepareImage(page.uri, needsBase64);
  return picked && { ...picked, fromScanner: true };
}

/**
 * Recorta el recibo de una página escaneada (`box`, en fracciones de la
 * imagen) y devuelve la copia que se guarda con el gasto.
 */
export async function cropReceipt(picked: Extract<PickedReceipt, { kind: 'image' }>, box: Box): Promise<{ base64: string; aspect: number }> {
  const { width, height } = picked.ocr;
  const crop = {
    originX: Math.round(box.x * width),
    originY: Math.round(box.y * height),
    width: Math.max(1, Math.round(box.w * width)),
    height: Math.max(1, Math.round(box.h * height)),
  };
  const ctx = ImageManipulator.manipulate(picked.ocr.uri).crop(crop);
  if (crop.width > STORED_WIDTH) ctx.resize({ width: STORED_WIDTH });
  const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.75, format: SaveFormat.JPEG, base64: true });
  if (!out.base64) throw new Error('crop');
  return { base64: out.base64, aspect: crop.height / crop.width };
}

async function readAsset(asset: DocumentPicker.DocumentPickerAsset): Promise<Uint8Array> {
  if (Platform.OS === 'web') {
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new File(asset.uri).bytes();
}

/** PDF, imagen o correo guardado (.eml) desde los archivos del dispositivo. */
export async function pickReceiptDocument(needsBase64 = true): Promise<PickedReceipt | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/*', 'message/rfc822', 'text/plain', 'text/html', '.eml'],
    copyToCacheDirectory: true,
    multiple: false,
    base64: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  if (asset.size && asset.size > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 20 MB).'));
  const name = asset.name ?? 'recibo';
  const mime = (asset.mimeType ?? '').toLowerCase();
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(name);
  const isImage = mime.startsWith('image/') || /\.(jpe?g|png|webp|heic|gif)$/i.test(name);

  if (isImage) return prepareImage(asset.uri, needsBase64);
  const bytes = await readAsset(asset);
  if (bytes.length > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 20 MB).'));
  if (isPdf) return { kind: 'pdf', base64: toB64(bytes), mime: 'application/pdf', name };

  const text = decodeText(bytes);
  if (looksLikeEmail(text) || /\.eml$/i.test(name) || mime === 'message/rfc822') return { kind: 'email', email: parseEmail(text), name };
  // texto o HTML sueltos (p. ej. un correo guardado como página)
  const plain = /<html|<body|<table/i.test(text) ? parseEmail(`Content-Type: text/html\n\n${text}`).text : text;
  return { kind: 'email', email: { from: null, subject: null, date: null, text: plain.slice(0, 60000), pdfs: [] }, name };
}

/**
 * Recibo que llegó por el menú Compartir. Un PDF de varias páginas se separa:
 * la primera página se devuelve ya y las demás pasan a la cola, cada una como
 * un recibo (varios recibos escaneados en un PDF). Con `whole` se lee entero.
 */
export async function openSharedReceipt(
  item: SharedItem,
  needsBase64: boolean,
  onProgress?: (s: OcrStage) => void,
): Promise<PickedReceipt | null> {
  if (item.kind === 'page') {
    const f = new File(Paths.cache, `compartido-${Date.now()}-${item.page}.jpg`);
    f.create({ overwrite: true });
    f.write(item.jpeg, { encoding: 'base64' });
    const picked = await prepareImage(f.uri, needsBase64);
    if (!picked) return null;
    return { ...picked, text: item.text, page: { page: item.page, pages: item.pages, pdfUri: item.file.uri } };
  }
  const { file } = item;
  if (file.size && file.size > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 20 MB).'));
  if (file.mime !== 'application/pdf') return prepareImage(file.uri, needsBase64);
  const bytes = await new File(file.uri).bytes();
  if (bytes.length > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 20 MB).'));
  const base64 = toB64(bytes);
  const whole: PickedReceipt = { kind: 'pdf', base64, mime: 'application/pdf', name: file.name };
  if (item.whole) return whole;
  const { pages } = await pdfPages(base64, MAX_SHARED, onProgress);
  if (pages.length < 2) return whole;
  const [first, ...rest] = pages.map((p, i) => ({
    kind: 'page' as const,
    file,
    page: i + 1,
    pages: pages.length,
    jpeg: p.jpeg,
    text: p.text,
  }));
  addPages(rest);
  return openSharedReceipt(first, needsBase64, onProgress);
}

/** Abre un recibo en PDF: en web, en otra pestaña; en el móvil, con el visor del sistema. */
export async function openPdf(dataUri: string, name = 'recibo.pdf'): Promise<void> {
  const b64 = dataUri.slice(dataUri.indexOf(',') + 1);
  if (Platform.OS === 'web') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const f = new File(Paths.cache, name.replace(/[^\w.-]+/g, '_'));
  if (f.exists) f.delete();
  f.create();
  await f.write(b64, { encoding: 'base64' });
  await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t('Recibo') });
}
