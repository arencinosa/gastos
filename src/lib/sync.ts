import type { SupabaseClient } from '@supabase/supabase-js';
import { openJson, sealJson } from './crypto';
import { hasAutoRate } from './currencies';
import { localDay } from './dates';
import { fetchRate, fxKey } from './fx';
import { toBase } from './money';
import type { LocalStore } from './store';
import { OPTIONAL_TABLES, TABLES, type Expense, type SyncRow, type TableName } from './types';

/** Margen para no perder filas confirmadas fuera de orden en el servidor. */
const OVERLAP_MS = 2 * 60 * 1000;
const PAGE = 500;

export interface SyncResult {
  pushed: number;
  pulled: number;
  /** Gastos recibidos que el dispositivo no tenía. */
  newExpenses: Expense[];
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

/** El servidor todavía no tiene la tabla (falta aplicar su migración). */
export function isMissingTable(t: TableName, error: { code?: string; message?: string } | null): boolean {
  if (!error || !OPTIONAL_TABLES.includes(t)) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /could not find the table|does not exist/i.test(error.message ?? '');
}

export async function push(sb: SupabaseClient, store: LocalStore, keyFor: KeyFor): Promise<number> {
  let n = 0;
  tables: for (const t of TABLES) {
    const me = store.settings.userId;
    const pending = store.pending(t).filter((r) => r.owner_id);
    // Las filas propias se insertan o actualizan; las de otros miembros del
    // grupo solo se actualizan (la política de inserción exige ser el propietario).
    const rows = pending.filter((r) => !me || r.owner_id === me);
    const others = pending.filter((r) => me && r.owner_id !== me);
    for (let i = 0; i < rows.length; i += PAGE) {
      const chunk = rows.slice(i, i + PAGE);
      const sealed = chunk.map((r) => encryptRow(t, r, keyFor)).filter((r): r is ServerRow => r != null);
      const { error } = await sb.from(t).upsert(sealed, { onConflict: 'id' });
      if (isMissingTable(t, error)) continue tables;
      if (error) throw new Error(`Error al subir ${t}: ${error.message}`);
      const sent = new Set(sealed.map((r) => r.id));
      const done = chunk.filter((r) => sent.has(r.id));
      store.markPushed(t, done);
      n += done.length;
    }
    for (const r of others) {
      const sealed = encryptRow(t, r, keyFor);
      if (!sealed) continue;
      const { error } = await sb
        .from(t)
        // ni el dueño ni el grupo de una fila ajena se cambian (el servidor lo rechaza)
        .update({ payload: sealed.payload, updated_at: sealed.updated_at, deleted_at: sealed.deleted_at })
        .eq('id', r.id);
      if (error) throw new Error(`Error al subir ${t}: ${error.message}`);
      store.markPushed(t, [r]);
      n++;
    }
  }
  return n;
}

export async function pull(
  sb: SupabaseClient,
  store: LocalStore,
  keyFor: KeyFor,
  onNew?: (expenses: Expense[]) => void,
): Promise<number> {
  // Las tablas se descargan a la vez: cada una lleva su propio cursor.
  const counts = await Promise.all(TABLES.map((t) => pullTable(sb, store, keyFor, t, onNew)));
  return counts.reduce((a, b) => a + b, 0);
}

async function pullTable(
  sb: SupabaseClient,
  store: LocalStore,
  keyFor: KeyFor,
  t: TableName,
  onNew?: (expenses: Expense[]) => void,
): Promise<number> {
  let n = 0;
  const cursor = store.settings.cursors[t];
  let since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
  let maxSeen = cursor ?? null;
  for (;;) {
    let q = sb.from(t).select(SELECT).order('synced_at', { ascending: true }).limit(PAGE);
    if (since) q = q.gt('synced_at', since);
    const { data, error } = await q;
    if (isMissingTable(t, error)) return n;
    if (error) throw new Error(`Error al descargar ${t}: ${error.message}`);
    const rows = (data ?? []) as unknown as (ServerRow & { synced_at: string })[];
    const plain = rows.map((r) => decryptRow(t, r, keyFor)).filter((r): r is SyncRow => r != null);
    if (onNew && t === 'expenses') onNew(plain.filter((r) => !store.get('expenses', r.id)) as Expense[]);
    store.applyRemote(t, plain as never);
    n += plain.length;
    if (rows.length) {
      const last = rows[rows.length - 1].synced_at;
      if (!maxSeen || Date.parse(last) > Date.parse(maxSeen)) maxSeen = last;
      since = last;
    }
    if (rows.length < PAGE) break;
  }
  if (maxSeen) store.setSettings({ cursors: { ...store.settings.cursors, [t]: maxSeen } });
  return n;
}

/** Tipos de cambio que fallaron hace poco (clave → cuándo): no se vuelven a pedir en cada sincronización. */
const failedRates = new Map<string, number>();
const RETRY_FAILED_MS = 15 * 60 * 1000;

async function rateFor(store: LocalStore, day: string, from: string, to: string): Promise<number | null> {
  const key = fxKey(day, from, to);
  const cached = store.settings.fxCache[key];
  if (cached != null) return cached;
  // sin conversión automática (p. ej. CUP) no hay nada que pedir: el tipo se escribe a mano
  if (!hasAutoRate(from) || !hasAutoRate(to)) return null;
  const failedAt = failedRates.get(key);
  if (failedAt != null && Date.now() - failedAt < RETRY_FAILED_MS) return null;
  try {
    const rate = await fetchRate(day, from, to);
    failedRates.delete(key);
    store.setSettings({ fxCache: { ...store.settings.fxCache, [key]: rate } });
    return rate;
  } catch {
    failedRates.set(key, Date.now());
    return null;
  }
}

/**
 * Completa la conversión de los gastos registrados sin conexión: a la moneda
 * principal y, si el gasto está en un evento con moneda propia, a la del evento.
 */
export async function fillMissingRates(store: LocalStore): Promise<number> {
  let n = 0;
  for (const e of store.all('expenses')) {
    const day = localDay(e.spent_at);
    const patch: Partial<typeof e> = {};
    if (e.amount_base == null) {
      const rate = await rateFor(store, day, e.currency, e.base_currency);
      if (rate != null) {
        patch.fx_rate = rate;
        patch.amount_base = toBase(e.amount, e.currency, e.base_currency, rate);
      }
    }
    const ev = store.get('events', e.event_id);
    const cur = ev && !ev.deleted_at ? ev.base_currency : null;
    if (cur && cur !== e.currency && cur !== e.base_currency && (e.event_currency !== cur || e.amount_event == null)) {
      const rate = await rateFor(store, day, e.currency, cur);
      if (rate != null) {
        patch.event_currency = cur;
        patch.event_fx_rate = rate;
        patch.amount_event = toBase(e.amount, e.currency, cur, rate);
      }
    }
    const gcur = e.group_id ? store.group(e.group_id)?.base_currency : null;
    if (
      gcur &&
      gcur !== e.currency &&
      gcur !== e.base_currency &&
      gcur !== (patch.event_currency ?? e.event_currency) &&
      (e.group_currency !== gcur || e.amount_group == null)
    ) {
      const rate = await rateFor(store, day, e.currency, gcur);
      if (rate != null) {
        patch.group_currency = gcur;
        patch.group_fx_rate = rate;
        patch.amount_group = toBase(e.amount, e.currency, gcur, rate);
      }
    }
    if (Object.keys(patch).length) {
      store.update('expenses', e.id, patch);
      n++;
    }
  }
  return n;
}

export async function syncAll(sb: SupabaseClient, store: LocalStore, keyFor: KeyFor): Promise<SyncResult> {
  await fillMissingRates(store);
  const pushed = await push(sb, store, keyFor);
  const newExpenses: Expense[] = [];
  const pulled = await pull(sb, store, keyFor, (rows) => newExpenses.push(...rows));
  await store.flush();
  return { pushed, pulled, newExpenses };
}
