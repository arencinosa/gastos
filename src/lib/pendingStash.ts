/**
 * Cambios sin subir que se conservan al cerrar sesión «de todas formas» (sin conexión, por ejemplo).
 *
 * Al cerrar sesión se borran los datos del dispositivo, pero las filas pendientes y la lista de fotos por subir se
 * guardan aparte, cifradas con la clave de la cuenta: nadie más que esa persona puede leerlas, aunque otra inicie
 * sesión en el mismo dispositivo. Cuando la misma persona vuelve a entrar y desbloquea su clave, se recuperan como
 * pendientes y se suben en la siguiente sincronización. Las fotos de esas subidas, que solo existen en el
 * dispositivo, se guardan también cifradas, porque al cerrar sesión se borran sus copias descifradas.
 */
import { fromB64, openBytes, openJson, sealBytes, sealJson, toB64 } from './crypto';
import type { KV } from './rowStore';
import type { LocalStore } from './store';
import { TABLES, type SyncRow, type TableName, type Tables } from './types';

const PREFIX = 'gastos:pendiente:';

interface Stash {
  v: 1;
  rows: Partial<Record<TableName, SyncRow[]>>;
  uploads: { id: string; groupId: string | null }[];
}

const aad = (userId: string) => `pendiente:${userId}`;
const photoName = (userId: string, id: string) => `${PREFIX}${userId}:foto:${id}`;
const photoAad = (userId: string, id: string) => `pendiente:${userId}:foto:${id}`;

/** Copias locales de las fotos (descifradas) y dónde guardar las cifradas. */
export interface PhotoVault {
  read(id: string): Promise<string | null>;
  write(id: string, b64: string): Promise<void>;
  sealed: KV;
}

async function read(kv: KV, userId: string, key: Uint8Array): Promise<Stash | null> {
  const sealed = await kv.getItem(PREFIX + userId);
  if (!sealed) return null;
  try {
    return openJson<Stash>(key, sealed, aad(userId));
  } catch {
    return null; // otra clave (p. ej. tras recuperar la cuenta): no se puede leer
  }
}

/** Cuántos cambios hay sin subir en el dispositivo. */
export function unsyncedIn(store: LocalStore): number {
  return store.pendingCount() + (store.settings.pendingUploads?.length ?? 0);
}

/**
 * Guarda aparte, cifrado con la clave de la cuenta, lo que el dispositivo no ha subido. Se une con lo que ya hubiera
 * guardado de otra vez (gana la versión más reciente de cada fila). Devuelve cuántos cambios guardó.
 */
export async function stashPending(
  store: LocalStore,
  kv: KV,
  userId: string,
  key: Uint8Array,
  photos?: PhotoVault,
): Promise<number> {
  const prev = await read(kv, userId, key);
  const stash: Stash = { v: 1, rows: {}, uploads: [] };
  let n = 0;
  for (const t of TABLES) {
    const byId = new Map<string, SyncRow>();
    for (const r of prev?.rows[t] ?? []) byId.set(r.id, r);
    for (const r of store.pending(t) as SyncRow[]) {
      const old = byId.get(r.id);
      if (!old || old.updated_at <= r.updated_at) byId.set(r.id, r);
    }
    if (byId.size) stash.rows[t] = [...byId.values()];
    n += byId.size;
  }
  const uploads = new Map((prev?.uploads ?? []).map((u) => [u.id, u]));
  for (const u of store.settings.pendingUploads ?? []) uploads.set(u.id, u);
  stash.uploads = [...uploads.values()];
  n += stash.uploads.length;
  if (photos) {
    for (const u of store.settings.pendingUploads ?? []) {
      const b64 = await photos.read(u.id);
      if (b64) await photos.sealed.setItem(photoName(userId, u.id), toB64(sealBytes(key, fromB64(b64), photoAad(userId, u.id))));
    }
  }
  if (!n) return 0;
  await kv.setItem(PREFIX + userId, sealJson(key, stash, aad(userId)));
  return n;
}

/** Recupera como pendientes los cambios guardados al cerrar sesión. Devuelve cuántos. */
export async function restorePending(
  store: LocalStore,
  kv: KV,
  userId: string,
  key: Uint8Array,
  photos?: PhotoVault,
): Promise<number> {
  const stash = await read(kv, userId, key);
  if (!stash) return 0;
  if (photos) {
    for (const u of stash.uploads) {
      const sealed = await photos.sealed.getItem(photoName(userId, u.id));
      if (!sealed) continue;
      try {
        await photos.write(u.id, toB64(openBytes(key, fromB64(sealed), photoAad(userId, u.id))));
      } catch {
        continue; // dañada: no impide recuperar lo demás
      }
      await photos.sealed.removeItem(photoName(userId, u.id));
    }
  }
  let n = 0;
  for (const t of TABLES) {
    const rows = stash.rows[t];
    if (rows?.length) n += store.restorePending(t, rows as Tables[typeof t][]);
  }
  if (stash.uploads.length) {
    const have = store.settings.pendingUploads ?? [];
    const add = stash.uploads.filter((u) => !have.some((h) => h.id === u.id));
    if (add.length) store.setSettings({ pendingUploads: [...have, ...add] });
    n += add.length;
  }
  await store.flush();
  await kv.removeItem(PREFIX + userId);
  return n;
}
