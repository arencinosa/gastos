import { Pressable, Text } from 'react-native';
import { store, useStoreVersion } from '../lib/db';
import { useSession } from '../lib/session';
import { colors } from './ui';

/** Estado de sincronización, visible solo cuando hay algo que contar. */
export function SyncBadge() {
  useStoreVersion();
  const { syncState, syncNow, localOnly, syncError } = useSession();
  if (localOnly) return null;
  const pending = store.pendingCount();
  let text: string | null = null;
  let color: string = colors.muted;
  if (syncState === 'offline') {
    text = pending ? `Sin conexión · ${pending} cambios se subirán al reconectar` : 'Sin conexión';
    color = colors.warn;
  } else if (syncState === 'error') {
    text = `No se pudo sincronizar. Toca para reintentar.${syncError ? ` (${syncError})` : ''}`;
    color = colors.danger;
  } else if (syncState === 'syncing') text = 'Sincronizando…';
  else if (pending) text = `${pending} cambios pendientes de subir`;
  if (!text) return null;
  return (
    <Pressable onPress={() => void syncNow()} style={{ marginBottom: 8 }}>
      <Text style={{ color, fontSize: 13 }}>{text}</Text>
    </Pressable>
  );
}
