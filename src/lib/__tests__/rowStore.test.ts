import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { KvRows, PREFIX, SqliteRows, type RowPersistence, type SqlDb, type TableChange } from '../rowStore';
import { LocalStore } from '../store';
import { cat, exp, MemoryKV } from './helpers';

/** SQLite real (el de Node) con la forma de expo-sqlite; cuenta las escrituras. */
function nodeDb(file = ':memory:') {
  const raw = new DatabaseSync(file);
  const writes: string[] = [];
  const db: SqlDb = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params) {
      writes.push(sql);
      raw.prepare(sql).run(...params);
    },
    async getAllAsync<T>(sql: string, params: (string | number | null)[]) {
      return raw.prepare(sql).all(...params) as T[];
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { db, writes };
}

async function open(kv: MemoryKV, sql = nodeDb()) {
  const s = new LocalStore(kv, undefined, new SqliteRows(async () => sql.db, kv));
  await s.load();
  return s;
}

describe('filas en SQLite', () => {
  it('copia lo que había en el almacén antiguo, con sus pendientes, y lo borra al arrancar la vez siguiente', async () => {
    const kv = new MemoryKV();
    const old = new LocalStore(kv);
    await old.load();
    old.applyRemote('categories', [cat('c1', 'Comida')]);
    old.insert('expenses', exp('x1') as never);
    await old.flush();
    expect(kv.data.has(PREFIX + 'expenses')).toBe(true);

    const sql = nodeDb();
    const s = await open(kv, sql);
    expect(s.get('categories', 'c1')?.name).toBe('Comida');
    expect(s.get('expenses', 'x1')?.amount).toBe(10);
    expect(s.pending('expenses').map((r) => r.id)).toEqual(['x1']);
    expect(s.pending('categories')).toEqual([]);
    // la copia antigua sigue ahí hasta comprobar que SQLite carga bien
    expect(kv.data.has(PREFIX + 'expenses')).toBe(true);

    const again = await open(kv, sql);
    expect(again.get('expenses', 'x1')?.amount).toBe(10);
    expect(kv.data.has(PREFIX + 'expenses')).toBe(false);
    // y no se vuelve a migrar aunque reaparezca algo con la clave antigua
    kv.data.set(PREFIX + 'expenses', JSON.stringify({ rows: [exp('viejo')], dirty: [] }));
    const third = await open(kv, sql);
    expect(third.get('expenses', 'viejo')).toBeUndefined();
  });

  it('guarda solo las filas que cambian, y también los borrados', async () => {
    const kv = new MemoryKV();
    const sql = nodeDb();
    const s = await open(kv, sql);
    s.applyRemote('expenses', Array.from({ length: 500 }, (_, i) => exp(`r${i}`, { group_id: i < 3 ? 'g1' : null })));
    await s.flush();

    sql.writes.length = 0;
    s.update('expenses', 'r10', { amount: 99 });
    await s.flush();
    expect(sql.writes).toHaveLength(1);
    expect(sql.writes[0]).toMatch(/^INSERT OR REPLACE INTO rows .* VALUES \(\?, \?, \?, \?\)$/);

    expect(s.purgeGroups(new Set())).toBe(3);
    await s.flush();

    const again = await open(kv, sql);
    expect(again.all('expenses')).toHaveLength(497);
    expect(again.get('expenses', 'r10')?.amount).toBe(99);
    expect(again.pending('expenses').map((r) => r.id)).toEqual(['r10']);
    expect(again.get('expenses', 'r0')).toBeUndefined();
  });

  it('al cerrar sesión no queda nada', async () => {
    const kv = new MemoryKV();
    const sql = nodeDb();
    const s = await open(kv, sql);
    s.insert('expenses', exp('x1') as never);
    await s.flush();
    await s.reset();
    const again = await open(kv, sql);
    expect(again.all('expenses')).toEqual([]);
    expect(again.pendingCount()).toBe(0);
  });

  it('si un guardado falla, lo vuelve a intentar con las mismas filas', async () => {
    const kv = new MemoryKV();
    const inner = new KvRows(kv);
    let fail = true;
    const flaky: RowPersistence = {
      load: () => inner.load(),
      clear: () => inner.clear(),
      save: async (c: TableChange[]) => {
        if (fail) throw new Error('disco lleno');
        await inner.save(c);
      },
    };
    const s = new LocalStore(kv, undefined, flaky);
    await s.load();
    s.insert('expenses', exp('x1') as never);
    await expect(s.flush()).rejects.toThrow('disco lleno');
    fail = false;
    await s.flush();
    const again = new LocalStore(kv);
    await again.load();
    expect(again.get('expenses', 'x1')).toBeDefined();
  });

  it('lee todas las tablas de una vez si el almacén sabe hacerlo', async () => {
    const kv = new MemoryKV();
    let calls = 0;
    const multi = Object.assign(kv, {
      multiGet: async (keys: readonly string[]) => {
        calls++;
        return keys.map((k) => [k, kv.data.get(k) ?? null] as const);
      },
    });
    const s = new LocalStore(multi);
    await s.load();
    expect(calls).toBe(1);
  });
});
