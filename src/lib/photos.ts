import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { fromB64, openBytes, sealBytes, toB64 } from './crypto';
import { activeKey, groupKey } from './keyring';
import { supabase } from './supabase';
import { t } from './i18n';

/**
 * Fotos (de eventos, y más adelante de recibos). Se reducen, se cifran en el
 * dispositivo y se suben a Supabase Storage como bytes ilegibles.
 * En el dispositivo se guarda una copia descifrada para verlas sin conexión.
 */
const BUCKET = 'photos';
const memory = new Map<string, string>(); // id -> base64 JPEG

const pathFor = (userId: string, id: string, groupId?: string | null) => (groupId ? `g/${groupId}/${id}` : `${userId}/${id}`);

/** Clave de la foto: la del grupo si el evento es compartido. */
function photoKey(groupId?: string | null): Uint8Array | null {
  if (groupId) return groupKey(groupId);
  return activeKey()?.key ?? null;
}

async function cacheGet(id: string): Promise<string | null> {
  if (memory.has(id)) return memory.get(id)!;
  let v: string | null = null;
  if (Platform.OS === 'web') v = await AsyncStorage.getItem(`gastos:photo:${id}`).catch(() => null);
  else {
    const f = new File(Paths.document, `photo-${id}.b64`);
    if (f.exists) v = await f.text();
  }
  if (v) memory.set(id, v);
  return v;
}

async function cachePut(id: string, b64: string): Promise<void> {
  memory.set(id, b64);
  if (Platform.OS === 'web') {
    // el almacenamiento del navegador es pequeño: si no cabe, solo queda en memoria
    await AsyncStorage.setItem(`gastos:photo:${id}`, b64).catch(() => undefined);
  } else {
    const f = new File(Paths.document, `photo-${id}.b64`);
    if (!f.exists) f.create();
    await f.write(b64);
  }
}

/** Abre la galería, reduce la foto y la devuelve en base64 (JPEG). */
export async function pickPhoto(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted && Platform.OS !== 'web') return null;
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (res.canceled || !res.assets?.[0]) return null;
  const small = await manipulateAsync(res.assets[0].uri, [{ resize: { width: 1200 } }], {
    compress: 0.7,
    format: SaveFormat.JPEG,
    base64: true,
  });
  return small.base64 ?? null;
}

/** Guarda la foto: copia local y, con cuenta, subida cifrada. */
export async function savePhoto(id: string, b64: string, groupId?: string | null): Promise<void> {
  await cachePut(id, b64);
  if (!supabase) return; // modo local
  const k = activeKey();
  const key = photoKey(groupId);
  if (!k || !key) throw new Error(groupId ? t('Falta la clave del grupo: sincroniza e inténtalo de nuevo.') : t('Cuenta bloqueada'));
  const sealed = sealBytes(key, fromB64(b64), `photo:${id}`);
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(pathFor(k.userId, id, groupId), sealed, { contentType: 'application/octet-stream', upsert: true });
  if (error) throw new Error(t('No se pudo subir la foto: {e}', { e: error.message }));
}

/** URI data: de la foto, descargándola y descifrándola si no está en el dispositivo. */
export async function loadPhoto(id: string, ownerId: string, groupId?: string | null): Promise<string | null> {
  const cached = await cacheGet(id);
  if (cached) return `data:image/jpeg;base64,${cached}`;
  const key = photoKey(groupId);
  if (!supabase || !key) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(pathFor(ownerId, id, groupId), 60);
  if (error || !data) return null;
  const res = await fetch(data.signedUrl);
  if (!res.ok) return null;
  const sealed = new Uint8Array(await res.arrayBuffer());
  try {
    const b64 = toB64(openBytes(key, sealed, `photo:${id}`));
    await cachePut(id, b64);
    return `data:image/jpeg;base64,${b64}`;
  } catch {
    return null;
  }
}

/** Base64 de una foto ya guardada (para volver a cifrarla al compartir el evento). */
export async function photoBase64(id: string, ownerId: string, groupId?: string | null): Promise<string | null> {
  const uri = await loadPhoto(id, ownerId, groupId);
  return uri ? uri.slice(uri.indexOf(',') + 1) : null;
}

export async function deletePhoto(id: string, ownerId: string, groupId?: string | null): Promise<void> {
  memory.delete(id);
  if (Platform.OS === 'web') await AsyncStorage.removeItem(`gastos:photo:${id}`).catch(() => undefined);
  else {
    const f = new File(Paths.document, `photo-${id}.b64`);
    if (f.exists) f.delete();
  }
  if (supabase) await supabase.storage.from(BUCKET).remove([pathFor(ownerId, id, groupId)]);
}
