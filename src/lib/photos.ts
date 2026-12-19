import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { fromB64, openBytes, sealBytes, toB64 } from './crypto';
import { fetchWithTimeout } from './fetchTimeout';
import { store } from './db';
import { activeKey, groupKey } from './keyring';
import { supabase } from './supabase';
import { t } from './i18n';
import type { KV } from './rowStore';

/**
 * Fotos de eventos y recibos (imagen o PDF). Se reducen, se cifran en el
 * dispositivo y se suben a Supabase Storage como bytes ilegibles.
 * En el dispositivo se guarda una copia descifrada para verlas sin conexión; al cerrar sesión se borra
 * (clearLocalPhotos), y las que aún no se han subido se guardan antes cifradas (pendingStash).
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

/**
 * Guarda la foto: copia local y, con cuenta, subida cifrada. Si no hay conexión,
 * la subida queda pendiente y se reintenta al sincronizar (recibos de viaje).
 */
export async function savePhoto(id: string, b64: string, groupId?: string | null): Promise<void> {
  await cachePut(id, b64);
  if (!supabase) return; // modo local
  const k = activeKey();
  const key = photoKey(groupId);
  if (!k || !key) throw new Error(groupId ? t('Falta la clave del grupo: sincroniza e inténtalo de nuevo.') : t('Cuenta bloqueada'));
  try {
    await upload(k.userId, id, b64, key, groupId);
  } catch {
    const pending = (store.settings.pendingUploads ?? []).filter((p) => p.id !== id);
    store.setSettings({ pendingUploads: [...pending, { id, groupId: groupId ?? null }] });
  }
}

async function upload(userId: string, id: string, b64: string, key: Uint8Array, groupId?: string | null): Promise<void> {
  const sealed = sealBytes(key, fromB64(b64), `photo:${id}`);
  const { error } = await supabase!.storage
    .from(BUCKET)
    .upload(pathFor(userId, id, groupId), sealed, { contentType: 'application/octet-stream', upsert: true });
  if (error) throw new Error(t('No se pudo subir la foto: {e}', { e: error.message }));
}

/** Sube las fotos y recibos que se guardaron sin conexión. */
export async function flushPendingUploads(): Promise<void> {
  const pending = store.settings.pendingUploads ?? [];
  const k = activeKey();
  if (!supabase || !k || !pending.length) return;
  const left: typeof pending = [];
  for (const p of pending) {
    const b64 = await cacheGet(p.id);
    const key = photoKey(p.groupId);
    if (!b64) continue; // ya no está en el dispositivo: no se puede subir
    if (!key) {
      left.push(p);
      continue;
    }
    try {
      await upload(k.userId, p.id, b64, key, p.groupId);
    } catch {
      left.push(p);
    }
  }
  const still = new Set(left.map((p) => p.id));
  // conserva lo que se añadió mientras tanto
  const added = (store.settings.pendingUploads ?? []).filter((p) => !pending.some((q) => q.id === p.id));
  const next = [...pending.filter((p) => still.has(p.id)), ...added];
  // solo si cambió: si no, cada fallo volvería a lanzar la sincronización
  if (next.length !== (store.settings.pendingUploads ?? []).length) store.setSettings({ pendingUploads: next });
}

/**
 * URI data: de la foto (o del recibo en PDF, con mime), descargándola y
 * descifrándola si no está en el dispositivo.
 */
export async function loadPhoto(
  id: string,
  ownerId: string,
  groupId?: string | null,
  mime = 'image/jpeg',
): Promise<string | null> {
  const cached = await cacheGet(id);
  if (cached) return `data:${mime};base64,${cached}`;
  const key = photoKey(groupId);
  if (!supabase || !key) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(pathFor(ownerId, id, groupId), 60);
  if (error || !data) return null;
  const res = await fetchWithTimeout(45_000)(data.signedUrl);
  if (!res.ok) return null;
  const sealed = new Uint8Array(await res.arrayBuffer());
  try {
    const b64 = toB64(openBytes(key, sealed, `photo:${id}`));
    await cachePut(id, b64);
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  }
}

/** Base64 de una foto ya guardada (para volver a cifrarla al compartir el evento). */
export async function photoBase64(id: string, ownerId: string, groupId?: string | null): Promise<string | null> {
  const uri = await loadPhoto(id, ownerId, groupId, 'application/octet-stream');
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

const WEB_PREFIX = 'gastos:photo:';
const isCopy = (name: string) => name.startsWith('photo-') && name.endsWith('.b64');

/** Borra todas las copias descifradas de fotos y recibos del dispositivo (al cerrar sesión). */
export async function clearLocalPhotos(): Promise<void> {
  memory.clear();
  if (Platform.OS === 'web') {
    const keys = (await AsyncStorage.getAllKeys().catch(() => [] as readonly string[])).filter((k) => k.startsWith(WEB_PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys).catch(() => undefined);
    return;
  }
  for (const f of Paths.document.list()) {
    if (f instanceof File && isCopy(f.name)) {
      try {
        f.delete();
      } catch {
        // si no se puede borrar una, se sigue con las demás
      }
    }
  }
}

/** Archivos con las fotos sin subir, cifradas, que se conservan tras cerrar sesión. */
const sealedDir = () => new Directory(Paths.document, 'pendiente');
const sealedFile = (key: string) => new File(sealedDir(), key.replace(/[^A-Za-z0-9-]/g, '_'));

const sealedBlobs: KV =
  Platform.OS === 'web'
    ? AsyncStorage
    : {
        async getItem(key) {
          const f = sealedFile(key);
          return f.exists ? f.text() : null;
        },
        async setItem(key, value) {
          const d = sealedDir();
          if (!d.exists) d.create();
          const f = sealedFile(key);
          if (!f.exists) f.create();
          await f.write(value);
        },
        async removeItem(key) {
          const f = sealedFile(key);
          if (f.exists) f.delete();
        },
      };

/** Acceso a las copias locales de las fotos, para guardar cifradas las que no se han subido. */
export const localPhotos = { read: cacheGet, write: cachePut, sealed: sealedBlobs };
