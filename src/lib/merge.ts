import type { SyncRow } from './types';

/**
 * Fusión de una fila remota con la local.
 * Gana la edición más reciente (updated_at); si la local tiene cambios
 * pendientes y es más nueva, se conserva para subirla después.
 */
export function mergeRow<T extends SyncRow>(local: T | undefined, localDirty: boolean, remote: T): { row: T; dirty: boolean } {
  if (!local) return { row: remote, dirty: false };
  if (localDirty && Date.parse(local.updated_at) > Date.parse(remote.updated_at)) return { row: local, dirty: true };
  return { row: remote, dirty: false };
}
