import { openDatabaseAsync } from 'expo-sqlite';
import { SqliteRows, type KV, type RowPersistence } from './rowStore';

/** En el móvil las filas van en SQLite: cada cambio escribe solo su fila. */
export function createRowPersistence(kv: KV): RowPersistence {
  return new SqliteRows(() => openDatabaseAsync('gastos.db'), kv);
}
