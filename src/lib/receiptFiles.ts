import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { toB64 } from './crypto';
import { t } from './i18n';
import { decodeText, looksLikeEmail, parseEmail, type ParsedEmail } from './receipts';

/** Archivo de recibo elegido por el usuario, listo para leer y guardar. */
export type PickedReceipt =
  | { kind: 'image'; base64: string; mime: 'image/jpeg' }
  | { kind: 'pdf'; base64: string; mime: 'application/pdf'; name: string }
  | { kind: 'email'; email: ParsedEmail; name: string };

/** Límite de tamaño: la API de Claude acepta hasta 32 MB por petición. */
const MAX_BYTES = 20 * 1024 * 1024;

async function shrink(uri: string): Promise<string | null> {
  // los recibos son largos y de letra pequeña: más resolución que las fotos de eventos
  const out = await manipulateAsync(uri, [{ resize: { width: 1600 } }], { compress: 0.75, format: SaveFormat.JPEG, base64: true });
  return out.base64 ?? null;
}

/** Foto del recibo con la cámara o de la galería. */
export async function pickReceiptImage(source: 'camera' | 'library'): Promise<PickedReceipt | null> {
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
  const b64 = await shrink(res.assets[0].uri);
  return b64 ? { kind: 'image', base64: b64, mime: 'image/jpeg' } : null;
}

async function readAsset(asset: DocumentPicker.DocumentPickerAsset): Promise<Uint8Array> {
  if (Platform.OS === 'web') {
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new File(asset.uri).bytes();
}

/** PDF, imagen o correo guardado (.eml) desde los archivos del dispositivo. */
export async function pickReceiptDocument(): Promise<PickedReceipt | null> {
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

  if (isImage) {
    const b64 = await shrink(asset.uri);
    return b64 ? { kind: 'image', base64: b64, mime: 'image/jpeg' } : null;
  }
  const bytes = await readAsset(asset);
  if (bytes.length > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 20 MB).'));
  if (isPdf) return { kind: 'pdf', base64: toB64(bytes), mime: 'application/pdf', name };

  const text = decodeText(bytes);
  if (looksLikeEmail(text) || /\.eml$/i.test(name) || mime === 'message/rfc822') return { kind: 'email', email: parseEmail(text), name };
  // texto o HTML sueltos (p. ej. un correo guardado como página)
  const plain = /<html|<body|<table/i.test(text) ? parseEmail(`Content-Type: text/html\n\n${text}`).text : text;
  return { kind: 'email', email: { from: null, subject: null, date: null, text: plain.slice(0, 60000), pdfs: [] }, name };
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
