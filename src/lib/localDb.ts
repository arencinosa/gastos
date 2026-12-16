import { openDatabaseAsync } from 'expo-sqlite';
import { SqliteRows, type KV, type RowPersistence } from './rowStore';

/** En el móvil las filas van en SQLite: cada cambio escribe solo su fila. */
export function createRowPersistence(kv: KV): RowPersistence {
  const rows = new SqliteRows(() => openDatabaseAsync('gastos.db'), kv);
  if (!__DEV__) return rows;
  // en desarrollo (Expo Go), la consola dice que los datos salen de SQLite
  return {
    load: async () => {
      const out = await rows.load();
      const l = rows.lastLoad;
      if (l) console.log(`[gastos] SQLite: ${l.rows} filas cargadas en ${l.ms} ms${l.migratedNow ? ' (migradas ahora desde AsyncStorage)' : ''}`);
      return out;
    },
    save: (c) => rows.save(c),
    clear: () => rows.clear(),
  };
}
