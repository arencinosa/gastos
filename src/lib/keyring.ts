/** Clave de datos activa en memoria (la fija la sesión al desbloquear). */
let dataKey: Uint8Array | null = null;
let ownerId: string | null = null;

export function setActiveKey(userId: string | null, key: Uint8Array | null): void {
  ownerId = userId;
  dataKey = key;
}

export function activeKey(): { userId: string; key: Uint8Array } | null {
  return ownerId && dataKey ? { userId: ownerId, key: dataKey } : null;
}
