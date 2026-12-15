import { KvRows, type KV, type RowPersistence } from './rowStore';

/** En la web las filas siguen en el almacenamiento del navegador, una clave por tabla. */
export function createRowPersistence(kv: KV): RowPersistence {
  return new KvRows(kv);
}
