/** Clave de datos activa en memoria (la fija la sesión al desbloquear). */
let dataKey: Uint8Array | null = null;
let ownerId: string | null = null;
/** Claves de los grupos a los que pertenece el usuario (fase 2). */
let groupKeys = new Map<string, Uint8Array>();

export function setActiveKey(userId: string | null, key: Uint8Array | null): void {
  ownerId = userId;
  dataKey = key;
  if (!key) groupKeys = new Map();
}

export function activeKey(): { userId: string; key: Uint8Array } | null {
  return ownerId && dataKey ? { userId: ownerId, key: dataKey } : null;
}

export function setGroupKeys(keys: Map<string, Uint8Array>): void {
  groupKeys = new Map(keys);
}

export function addGroupKey(groupId: string, key: Uint8Array): void {
  groupKeys.set(groupId, key);
}

export function groupKey(groupId: string | null | undefined): Uint8Array | null {
  return groupId ? (groupKeys.get(groupId) ?? null) : null;
}

/** Clave para cifrar una fila: la del grupo si es compartida, la de la cuenta si no. */
export function keyForRow(row: { group_id: string | null }): Uint8Array | null {
  return row.group_id ? groupKey(row.group_id) : dataKey;
}
