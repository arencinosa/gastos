import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as IntentLauncher from 'expo-intent-launcher';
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
 * Recorta un trozo (`box`, en fracciones) de una imagen: un recibo de los
 * varios que había en una foto o página escaneada. Devuelve la copia para
 * leerlo y la más pequeña que se guarda con el gasto.
 */
export async function cropImage(
  uri: string,
  box: { x: number; y: number; w: number; h: number },
  needsBase64: boolean,
): Promise<{ ocr: { uri: string; base64: string | null; width: number; height: number }; stored: string }> {
  const loaded = await ImageManipulator.manipulate(uri).renderAsync();
  const { width, height } = loaded;
  const crop = {
    originX: Math.round(box.x * width),
    originY: Math.round(box.y * height),
    width: Math.max(1, Math.min(width - Math.round(box.x * width), Math.round(box.w * width))),
    height: Math.max(1, Math.min(height - Math.round(box.y * height), Math.round(box.h * height))),
  };
  const part = await ImageManipulator.manipulate(loaded).crop(crop).renderAsync();
  const ocr = await part.saveAsync({ compress: 0.9, format: SaveFormat.JPEG, base64: needsBase64 });
  const storeCtx = ImageManipulator.manipulate(part);
  if (part.width > STORED_WIDTH) storeCtx.resize({ width: STORED_WIDTH });
  const stored = await (await storeCtx.renderAsync()).saveAsync({ compress: 0.75, format: SaveFormat.JPEG, base64: true });
  if (!stored.base64) throw new Error('crop');
  return { ocr: { uri: ocr.uri, base64: ocr.base64 ?? null, width: part.width, height: part.height }, stored: stored.base64 };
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

/** Archivo elegido de los del dispositivo (o de una carpeta, en la web), aún sin leer. */
export interface ReceiptFile {
  name: string;
  uri: string;
  mime: string;
  size: number | null;
  /** En la web, el archivo mismo. */
  blob?: Blob;
}

const fromAsset = (a: DocumentPicker.DocumentPickerAsset): ReceiptFile => ({
  name: a.name ?? 'recibo',
  uri: a.uri,
  mime: (a.mimeType ?? '').toLowerCase(),
  size: a.size ?? null,
  blob: a.file,
});

async function readFile(f: ReceiptFile): Promise<Uint8Array> {
  if (Platform.OS === 'web') {
    const blob = f.blob ?? (await (await fetch(f.uri)).blob());
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new File(f.uri).bytes();
}

const RECEIPT_TYPES = ['application/pdf', 'image/*', 'message/rfc822', 'text/plain', 'text/html', '.eml'];

/**
 * Un archivo del dispositivo: imagen (también desde Fotos o la galería, que salen
 * en el mismo selector), PDF o correo guardado (.eml). Se distingue por su tipo.
 */
export async function pickReceiptDocument(needsBase64 = true): Promise<PickedReceipt | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: RECEIPT_TYPES, copyToCacheDirectory: true, multiple: false, base64: false });
  if (res.canceled || !res.assets?.[0]) return null;
  return loadReceiptFile(fromAsset(res.assets[0]), needsBase64);
}

/** Varios recibos de una vez: lo que el escáner dejó en una carpeta o llegó por correo. */
export async function pickReceiptFiles(): Promise<ReceiptFile[]> {
  const res = await DocumentPicker.getDocumentAsync({ type: RECEIPT_TYPES, copyToCacheDirectory: true, multiple: true, base64: false });
  if (res.canceled || !res.assets?.length) return [];
  return res.assets.map(fromAsset);
}

/** ¿Se puede elegir una carpeta entera? Solo en la web (navegadores de ordenador). */
export const canPickFolder = () => Platform.OS === 'web' && typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input');

/** En la web: todos los archivos de una carpeta (la del escáner), con sus subcarpetas. */
export function pickReceiptFolder(): Promise<ReceiptFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('webkitdirectory', '');
    input.style.display = 'none';
    let done = false;
    const finish = (files: ReceiptFile[]) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => {
      const list = Array.from(input.files ?? []);
      finish(list.map((f) => ({ name: f.name, uri: '', mime: f.type.toLowerCase(), size: f.size, blob: f })));
    });
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

const isPdfFile = (f: ReceiptFile) => f.mime === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImageFile = (f: ReceiptFile) => f.mime.startsWith('image/') || /\.(jpe?g|png|webp|heic|gif)$/i.test(f.name);

/** Lee un archivo elegido: foto lista para el OCR, PDF o correo. */
export async function loadReceiptFile(f: ReceiptFile, needsBase64 = true): Promise<PickedReceipt | null> {
  if (f.size && f.size > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 20 MB).'));
  const name = f.name;
  if (isImageFile(f)) {
    if (!f.uri && f.blob) {
      // archivo de una carpeta (web): se lee desde una URL temporal
      const url = URL.createObjectURL(f.blob);
      try {
        return await prepareImage(url, needsBase64);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return prepareImage(f.uri, needsBase64);
  }
  const bytes = await readFile(f);
  if (bytes.length > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 20 MB).'));
  if (isPdfFile(f)) return { kind: 'pdf', base64: toB64(bytes), mime: 'application/pdf', name };

  const text = decodeText(bytes);
  if (looksLikeEmail(text) || /\.eml$/i.test(name) || f.mime === 'message/rfc822') return { kind: 'email', email: parseEmail(text), name };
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

/** Guarda una imagen (base64) en la caché para pasarla por el OCR nativo, que lee archivos. */
export async function cacheImage(base64: string, name: string): Promise<string> {
  const f = new File(Paths.cache, name.replace(/[^\w.-]+/g, '_'));
  if (f.exists) f.delete();
  f.create();
  await f.write(base64, { encoding: 'base64' });
  return f.uri;
}

/** Borra una imagen de la caché. */
export function dropCached(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // ya no estaba
  }
}


/** Carpeta de la caché para los PDF descifrados mientras se ven. */
const OPEN_DIR = 'recibos-abiertos';

/** Borra las copias descifradas de recibos que se abrieron para verlos (al iniciar la app y antes de abrir otro). */
export function clearOpenedReceipts(): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = new Directory(Paths.cache, OPEN_DIR);
    if (dir.exists) dir.delete();
  } catch {
    // se intentará la próxima vez
  }
}

/**
 * Abre un recibo en PDF: en web, en otra pestaña; en Android, en el visor de PDF (si no hay ninguno, con
 * «Compartir»); en iOS, con la hoja del sistema, que lo previsualiza. La copia descifrada se borra al volver en iOS;
 * en Android, la próxima vez o al iniciar la app (algunos visores devuelven el control antes de haberlo leído).
 */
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
  clearOpenedReceipts();
  const dir = new Directory(Paths.cache, OPEN_DIR);
  dir.create();
  const f = new File(dir, name.replace(/[^\w.-]+/g, '_'));
  f.create();
  try {
    await f.write(b64, { encoding: 'base64' });
    if (Platform.OS === 'android') {
      try {
        // FLAG_GRANT_READ_URI_PERMISSION: el visor puede leer el archivo; la promesa se cumple al volver de él
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: f.contentUri, type: 'application/pdf', flags: 1 });
        return;
      } catch {
        // sin visor de PDF instalado: se ofrece compartirlo
      }
    }
    await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t('Recibo') });
  } finally {
    if (Platform.OS === 'ios') clearOpenedReceipts();
  }
}
