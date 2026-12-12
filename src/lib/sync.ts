import type { SupabaseClient } from '@supabase/supabase-js';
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

function strip(row: SyncRow): Record<string, unknown> {
  const { synced_at: _ignored, ...rest } = row as SyncRow & { synced_at?: string };
  return rest;
}

export async function push(sb: SupabaseClient, store: LocalStore): Promise<number> {
  let n = 0;
  for (const t of TABLES) {
    const rows = store.pending(t).filter((r) => r.owner_id);
    for (let i = 0; i < rows.length; i += PAGE) {
      const chunk = rows.slice(i, i + PAGE);
      const { error } = await sb.from(t).upsert(chunk.map(strip), { onConflict: 'id' });
      if (error) throw new Error(`Error al subir ${t}: ${error.message}`);
      store.markPushed(t, chunk);
      n += chunk.length;
    }
  }
  return n;
}

export async function pull(sb: SupabaseClient, store: LocalStore): Promise<number> {
  let n = 0;
  for (const t of TABLES) {
    const cursor = store.settings.cursors[t];
    let since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
    let maxSeen = cursor ?? null;
    for (;;) {
      let q = sb.from(t).select('*').order('synced_at', { ascending: true }).limit(PAGE);
      if (since) q = q.gt('synced_at', since);
      const { data, error } = await q;
      if (error) throw new Error(`Error al descargar ${t}: ${error.message}`);
      const rows = (data ?? []) as (SyncRow & { synced_at: string })[];
      store.applyRemote(t as TableName, rows as never);
      n += rows.length;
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

export async function syncAll(sb: SupabaseClient, store: LocalStore): Promise<SyncResult> {
  await fillMissingRates(store);
  const pushed = await push(sb, store);
  const pulled = await pull(sb, store);
  await store.flush();
  return { pushed, pulled };
}
