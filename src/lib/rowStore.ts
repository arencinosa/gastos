import { TABLES, type SyncRow, type TableName } from './types';

/** Almacenamiento clave-valor (AsyncStorage en la app, memoria en tests). */
export interface KV {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  /** Lee varias claves de una vez (AsyncStorage lo trae); si falta, se leen una a una. */
  multiGet?(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
}

/** Contenido guardado de una tabla: sus filas y cuáles faltan por subir. */
export interface TableDump {
  rows: SyncRow[];
  dirty: string[];
}

/** Cambios de una tabla desde el último guardado. */
export interface TableChange {
  table: TableName;
  /** Filas nuevas o modificadas, con su marca de pendiente de subir. */
  put: { row: SyncRow; dirty: boolean }[];
  /** Filas que ya no están en el dispositivo. */
  del: string[];
  /** La tabla entera, para los almacenes que la guardan de una pieza. */
  whole: () => TableDump;
}

/** Dónde guarda el dispositivo las filas de las tablas. */
export interface RowPersistence {
  load(): Promise<Partial<Record<TableName, TableDump>>>;
  save(changes: TableChange[]): Promise<void>;
  clear(): Promise<void>;
}

/** Clave con la que se guardaba (y se guarda en la web) cada tabla en el almacén clave-valor. */
export const PREFIX = 'gastos:v1:';

async function readKeys(kv: KV, keys: string[]): Promise<Map<string, string | null>> {
  if (kv.multiGet) return new Map((await kv.multiGet(keys)).map(([k, v]) => [k, v]));
  const values = await Promise.all(keys.map((k) => kv.getItem(k)));
  return new Map(keys.map((k, i) => [k, values[i]]));
}

/** Lee las tablas guardadas como un JSON por tabla. */
export async function readKvTables(kv: KV): Promise<Partial<Record<TableName, TableDump>>> {
  const raw = await readKeys(kv, TABLES.map((t) => PREFIX + t));
  const out: Partial<Record<TableName, TableDump>> = {};
  for (const t of TABLES) {
    const s = raw.get(PREFIX + t);
    if (s) out[t] = JSON.parse(s) as TableDump;
  }
  return out;
}

/**
 * Una tabla entera por clave, como JSON. Es lo que usa la web (localStorage) y
 * lo que usaba el móvil antes de SQLite: cada cambio reescribe la tabla.
 */
export class KvRows implements RowPersistence {
  constructor(private kv: KV) {}

  load() {
    return readKvTables(this.kv);
  }

  async save(changes: TableChange[]) {
    for (const c of changes) await this.kv.setItem(PREFIX + c.table, JSON.stringify(c.whole()));
  }

  async clear() {
    for (const t of TABLES) await this.kv.removeItem(PREFIX + t);
  }
}

/** Lo que se usa de una base SQLite (cumplido por la de expo-sqlite). */
export interface SqlDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: (string | number | null)[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params: (string | number | null)[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS rows (
  tbl TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  dirty INTEGER NOT NULL,
  PRIMARY KEY (tbl, id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
`;

/** Filas por sentencia al escribir en bloque (4 parámetros por fila). */
const CHUNK = 200;

/**
 * Filas en SQLite, una por registro: guardar un cambio escribe solo esa fila.
 * La primera vez copia, en una transacción, lo que había guardado en el
 * almacén clave-valor; esa copia antigua se borra al arrancar la vez siguiente,
 * cuando SQLite ya ha demostrado que carga bien.
 */
export class SqliteRows implements RowPersistence {
  private ready: Promise<SqlDb> | null = null;
  /** Qué pasó en la última carga, para comprobarlo en desarrollo. */
  lastLoad: { migratedNow: boolean; rows: number; ms: number } | null = null;

  constructor(private open: () => Promise<SqlDb>, private legacy: KV) {}

  private db(): Promise<SqlDb> {
    this.ready ??= this.open().then(async (db) => {
      await db.execAsync(SCHEMA);
      return db;
    });
    return this.ready;
  }

  async load(): Promise<Partial<Record<TableName, TableDump>>> {
    const t0 = Date.now();
    const db = await this.db();
    const meta = new Set((await db.getAllAsync<{ key: string }>('SELECT key FROM meta', [])).map((m) => m.key));
    const migrated = meta.has('migrated');
    if (!migrated) await this.migrate(db);
    const out: Partial<Record<TableName, TableDump>> = {};
    const rows = await db.getAllAsync<{ tbl: TableName; id: string; data: string; dirty: number }>(
      'SELECT tbl, id, data, dirty FROM rows',
      [],
    );
    for (const r of rows) {
      const d = (out[r.tbl] ??= { rows: [], dirty: [] });
      d.rows.push(JSON.parse(r.data) as SyncRow);
      if (r.dirty) d.dirty.push(r.id);
    }
    if (migrated && !meta.has('legacyDropped')) {
      await this.dropLegacy();
      await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', ['legacyDropped', new Date().toISOString()]);
    }
    this.lastLoad = { migratedNow: !migrated, rows: rows.length, ms: Date.now() - t0 };
    return out;
  }

  private async migrate(db: SqlDb) {
    const old = await readKvTables(this.legacy);
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM rows', []);
      for (const t of TABLES) {
        const d = old[t];
        if (!d) continue;
        const dirty = new Set(d.dirty);
        await this.upsert(db, t, d.rows.map((row) => ({ row, dirty: dirty.has(row.id) })));
      }
      await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', ['migrated', new Date().toISOString()]);
    });
  }

  private async dropLegacy() {
    for (const t of TABLES) await this.legacy.removeItem(PREFIX + t).catch(() => undefined);
  }

  private async upsert(db: SqlDb, t: TableName, put: TableChange['put']) {
    for (let i = 0; i < put.length; i += CHUNK) {
      const part = put.slice(i, i + CHUNK);
      await db.runAsync(
        `INSERT OR REPLACE INTO rows (tbl, id, data, dirty) VALUES ${part.map(() => '(?, ?, ?, ?)').join(', ')}`,
        part.flatMap(({ row, dirty }) => [t, row.id, JSON.stringify(row), dirty ? 1 : 0]),
      );
    }
  }

  async save(changes: TableChange[]) {
    const db = await this.db();
    await db.withTransactionAsync(async () => {
      for (const c of changes) {
        await this.upsert(db, c.table, c.put);
        for (let i = 0; i < c.del.length; i += CHUNK) {
          const part = c.del.slice(i, i + CHUNK);
          await db.runAsync(`DELETE FROM rows WHERE tbl = ? AND id IN (${part.map(() => '?').join(', ')})`, [c.table, ...part]);
        }
      }
    });
  }

  async clear() {
    const db = await this.db();
    await db.runAsync('DELETE FROM rows', []);
    await this.dropLegacy();
  }
}
