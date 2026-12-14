import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import type { BankStatement } from './bankFormats';
import { t } from './i18n';

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Texto de un extracto: UTF-8 si es válido; si no, Windows-1252/Latin-1, que
 * es lo que usan algunos bancos (Desjardins, BNC) para los acentos.
 */
export function decodeStatement(bytes: Uint8Array): string {
  try {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // no es UTF-8
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

/** Elige un extracto CSV, OFX o QFX y devuelve su nombre y su texto. */
export async function pickStatementFile(): Promise<{ name: string; text: string } | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === 'web' ? ['.csv', '.ofx', '.qfx', '.qbo', 'text/csv', 'text/plain'] : ['*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  if (asset.size && asset.size > MAX_BYTES) throw new Error(t('El archivo es demasiado grande (máximo 5 MB).'));
  let bytes: Uint8Array;
  if (Platform.OS === 'web') {
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    bytes = new Uint8Array(await blob.arrayBuffer());
  } else {
    bytes = await new File(asset.uri).bytes();
  }
  return { name: asset.name ?? 'extracto', text: decodeStatement(bytes) };
}

/** Extracto leído que espera revisión (se pasa de la pantalla de cuentas a la de revisión). */
export interface PendingImport {
  accountId: string;
  fileName: string;
  statement: BankStatement;
}

let pending: PendingImport | null = null;

export function setPendingImport(p: PendingImport | null): void {
  pending = p;
}

export function getPendingImport(): PendingImport | null {
  return pending;
}
