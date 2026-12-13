import type { SupabaseClient } from '@supabase/supabase-js';
import { openJson, sealJson } from './crypto';
import { localDay } from './dates';
import { fetchRate, fxKey } from './fx';
import { toBase } from './money';
import type { LocalStore } from './store';
import { TABLES, type SyncRow, type TableName } from './types';

/** Margen para no perder filas confirmadas fuera de orden en el servidor. */
const OVERLAP_MS = 2 * 60 * 1000;
const PAGE = 500;

export interface SyncResult {
  pushed: number;
  pulled: number;
}

/** Lo único que el servidor ve en claro de cada fila. */
const META = ['id', 'owner_id', 'group_id', 'created_at', 'updated_at', 'deleted_at'] as const;
const SELECT = [...META, 'synced_at', 'payload'].join(',');

export interface ServerRow {
  id: string;
  owner_id: string | null;
  group_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  synced_at?: string;
  payload: string;
}

/** Elige la clave de una fila: la del usuario o, en fase 2, la del grupo. */
export type KeyFor = (row: { group_id: string | null }) => Uint8Array | null;

export function encryptRow(t: TableName, row: SyncRow, keyFor: KeyFor): ServerRow | null {
  const key = keyFor(row);
  if (!key) return null;
  const content: Record<string, unknown> = { ...row };
  for (const k of [...META, 'synced_at']) delete content[k];
  const meta = Object.fromEntries(META.map((k) => [k, row[k]])) as Omit<ServerRow, 'payload'>;
  return { ...meta, payload: sealJson(key, content, `${t}:${row.id}`) };
}

export function decryptRow(t: TableName, row: ServerRow, keyFor: KeyFor): SyncRow | null {
  const key = keyFor(row);
  if (!key) return null;
  try {
    const content = openJson<Record<string, unknown>>(key, row.payload, `${t}:${row.id}`);
    const meta = Object.fromEntries(META.map((k) => [k, row[k]]));
    return { ...content, ...meta } as unknown as SyncRow;
  } catch {
    return null; // fila manipulada o clave equivocada: se ignora
  }
}

export async function push(sb: SupabaseClient, store: LocalStore, keyFor: KeyFor): Promise<number> {
  let n = 0;
  for (const t of TABLES) {
    const rows = store.pending(t).filter((r) => r.owner_id);
    for (let i = 0; i < rows.length; i += PAGE) {
      const chunk = rows.slice(i, i + PAGE);
      const sealed = chunk.map((r) => encryptRow(t, r, keyFor)).filter((r): r is ServerRow => r != null);
      const { error } = await sb.from(t).upsert(sealed, { onConflict: 'id' });
      if (error) throw new Error(`Error al subir ${t}: ${error.message}`);
      const sent = new Set(sealed.map((r) => r.id));
      const done = chunk.filter((r) => sent.has(r.id));
      store.markPushed(t, done);
      n += done.length;
    }
  }
  return n;
}

export async function pull(sb: SupabaseClient, store: LocalStore, keyFor: KeyFor): Promise<number> {
  let n = 0;
  for (const t of TABLES) {
    const cursor = store.settings.cursors[t];
    let since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
    let maxSeen = cursor ?? null;
    for (;;) {
      let q = sb.from(t).select(SELECT).order('synced_at', { ascending: true }).limit(PAGE);
      if (since) q = q.gt('synced_at', since);
      const { data, error } = await q;
      if (error) throw new Error(`Error al descargar ${t}: ${error.message}`);
      const rows = (data ?? []) as unknown as (ServerRow & { synced_at: string })[];
      const plain = rows.map((r) => decryptRow(t, r, keyFor)).filter((r): r is SyncRow => r != null);
      store.applyRemote(t as TableName, plain as never);
      n += plain.length;
      if (rows.length) {
        const last = rows[rows.length - 1].synced_at;
        if (!maxSeen || Date.parse(last) > Date.parse(maxSeen)) maxSeen = last;
        since = last;
      }
      if (rows.length < PAGE) break;
    }
    if (maxSeen) store.setSettings({ cursors: { ...store.settings.cursors, [t]: maxSeen } });
  }
  return n;
}

/** Completa la conversión de los gastos registrados sin conexión. */
export async function fillMissingRates(store: LocalStore): Promise<number> {
  let n = 0;
  for (const e of store.all('expenses')) {
    if (e.amount_base != null) continue;
    const day = localDay(e.spent_at);
    const key = fxKey(day, e.currency, e.base_currency);
    let rate = store.settings.fxCache[key];
    if (rate == null) {
      try {
        rate = await fetchRate(day, e.currency, e.base_currency);
      } catch {
        continue;
      }
      store.setSettings({ fxCache: { ...store.settings.fxCache, [key]: rate } });
    }
    store.update('expenses', e.id, { fx_rate: rate, amount_base: toBase(e.amount, e.currency, e.base_currency, rate) });
    n++;
  }
  return n;
}

export async function syncAll(sb: SupabaseClient, store: LocalStore, keyFor: KeyFor): Promise<SyncResult> {
  await fillMissingRates(store);
  const pushed = await push(sb, store, keyFor);
  const pulled = await pull(sb, store, keyFor);
  await store.flush();
  return { pushed, pulled };
}
