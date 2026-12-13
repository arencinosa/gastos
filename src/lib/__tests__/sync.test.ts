import { describe, expect, it } from 'vitest';
import { LocalStore } from '../store';
import { randomBytes } from '@noble/hashes/utils.js';
import { pull, push, type KeyFor } from '../sync';
import { cat, exp, MemoryKV } from './helpers';

/** Imitación mínima del cliente de Supabase: upsert y select paginado por synced_at. */
function fakeSupabase() {
  const db: Record<string, Map<string, Record<string, unknown>>> = {};
  let clock = Date.parse('2026-05-01T00:00:00Z');
  const table = (t: string) => (db[t] ??= new Map());
  const client = {
    from(t: string) {
      const filters: { gt?: string; limit?: number } = {};
      const query = {
        select: () => query,
        order: () => query,
        limit: (n: number) => ((filters.limit = n), query),
        gt: (_c: string, v: string) => ((filters.gt = v), query),
        then(resolve: (r: { data: unknown[]; error: null }) => void) {
          let rows = [...table(t).values()].sort((a, b) => String(a.synced_at).localeCompare(String(b.synced_at)));
          if (filters.gt) rows = rows.filter((r) => Date.parse(String(r.synced_at)) > Date.parse(filters.gt!));
          resolve({ data: rows.slice(0, filters.limit ?? 1000).map((r) => ({ ...r })), error: null });
        },
      };
      return {
        ...query,
        upsert: async (rows: Record<string, unknown>[]) => {
          for (const r of rows) {
            clock += 1000;
            table(t).set(String(r.id), { ...r, synced_at: new Date(clock).toISOString().replace('Z', '+00:00') });
          }
          return { error: null };
        },
      };
    },
  };
  return { client: client as never, db };
}

const KEY = randomBytes(32);
const keyFor: KeyFor = (r) => (r.group_id ? null : KEY);

async function newStore() {
  const s = new LocalStore(new MemoryKV());
  await s.load();
  return s;
}

describe('sync entre dos dispositivos', () => {
  it('sube cambios de uno y los baja en el otro, incluidos borrados', async () => {
    const { client, db } = fakeSupabase();
    const phone = await newStore();
    const web = await newStore();
    phone.setSettings({ userId: 'u1' });
    web.setSettings({ userId: 'u1' });

    phone.insert('categories', { ...cat('c1', 'Comida'), owner_id: undefined } as never);
    phone.insert('expenses', { ...exp('x1', { category_id: 'c1' }), owner_id: undefined } as never);
    expect(phone.pendingCount()).toBe(2);
    expect(await push(client, phone, keyFor)).toBe(2);
    expect(phone.pendingCount()).toBe(0);
    expect(db.expenses.get('x1')?.owner_id).toBe('u1');
    // el servidor solo guarda metadatos y contenido cifrado
    const stored = db.expenses.get('x1')!;
    expect(Object.keys(stored).sort()).toEqual(
      ['created_at', 'deleted_at', 'group_id', 'id', 'owner_id', 'payload', 'synced_at', 'updated_at'].sort(),
    );
    expect(JSON.stringify([...db.expenses.values(), ...db.categories.values()])).not.toMatch(/Montreal|Comida|Canad/);

    await pull(client, web, keyFor);
    expect(web.get('expenses', 'x1')?.amount).toBe(10);

    web.remove('expenses', 'x1');
    await push(client, web, keyFor);
    await pull(client, phone, keyFor);
    expect(phone.all('expenses')).toHaveLength(0);
    expect(phone.get('expenses', 'x1')?.deleted_at).toBeTruthy();
  });

  it('no pierde una edición local hecha sin conexión', async () => {
    const { client } = fakeSupabase();
    const a = await newStore();
    const b = await newStore();
    a.setSettings({ userId: 'u1' });
    b.setSettings({ userId: 'u1' });
    a.insert('expenses', exp('x1') as never);
    await push(client, a, keyFor);
    await pull(client, b, keyFor);
    // a edita sin conexión más tarde que la versión del servidor
    await new Promise((r) => setTimeout(r, 5));
    a.update('expenses', 'x1', { amount: 99 });
    await pull(client, a, keyFor);
    expect(a.get('expenses', 'x1')?.amount).toBe(99);
    expect(a.pendingCount()).toBe(1);
    await push(client, a, keyFor);
    await pull(client, b, keyFor);
    expect(b.get('expenses', 'x1')?.amount).toBe(99);
  });

  it('pagina descargas grandes', async () => {
    const { client } = fakeSupabase();
    const a = await newStore();
    const b = await newStore();
    a.setSettings({ userId: 'u1' });
    b.setSettings({ userId: 'u1' });
    for (let i = 0; i < 1203; i++) a.insert('expenses', exp(`x${i}`) as never);
    await push(client, a, keyFor);
    expect(await pull(client, b, keyFor)).toBe(1203);
    expect(b.all('expenses')).toHaveLength(1203);
  });
});

describe('cifrado en la sincronización', () => {
  it('con otra clave no se puede leer nada y una fila manipulada se descarta', async () => {
    const { client, db } = fakeSupabase();
    const a = await newStore();
    a.setSettings({ userId: 'u1' });
    a.insert('expenses', exp('x1') as never);
    a.insert('expenses', exp('x2') as never);
    await push(client, a, keyFor);
    // payload de x1 copiado a x2: los datos asociados (tabla e id) lo invalidan
    db.expenses.get('x2')!.payload = db.expenses.get('x1')!.payload;
    const b = await newStore();
    b.setSettings({ userId: 'u1' });
    await pull(client, b, keyFor);
    expect(b.all('expenses').map((e) => e.id)).toEqual(['x1']);
    const intruder = await newStore();
    const other = randomBytes(32);
    expect(await pull(client, intruder, () => other)).toBe(0);
  });
});

describe('datos creados sin cuenta', () => {
  it('pasan al usuario y se funden con categorías del mismo nombre', async () => {
    const s = await newStore();
    s.insert('categories', { ...cat('local-food', 'Comida'), owner_id: undefined } as never);
    s.insert('categories', { ...cat('local-pets', 'Mascotas'), owner_id: undefined } as never);
    s.insert('expenses', { ...exp('x1', { category_id: 'local-food', paid_by: null }), owner_id: undefined } as never);
    // categorías por defecto que llegan de la cuenta
    s.applyRemote('categories', [cat('srv-food', 'comida')]);
    s.adoptLocalData('u1');
    expect(s.get('categories', 'local-food')).toBeUndefined();
    expect(s.get('categories', 'local-pets')?.owner_id).toBe('u1');
    expect(s.get('expenses', 'x1')?.category_id).toBe('srv-food');
    expect(s.get('expenses', 'x1')?.paid_by).toBe('u1');
    expect(s.pending('expenses').every((r) => r.owner_id === 'u1')).toBe(true);
  });

  it('persiste en disco y recarga', async () => {
    const kv = new MemoryKV();
    const s = new LocalStore(kv);
    await s.load();
    s.insert('expenses', exp('x1') as never);
    await s.flush();
    const again = new LocalStore(kv);
    await again.load();
    expect(again.get('expenses', 'x1')?.amount).toBe(10);
    expect(again.pendingCount()).toBe(1);
  });
});
