import { ActivityIndicator, Pressable, Text } from 'react-native';
import { store, useStoreVersion } from '../lib/db';
import { useSession } from '../lib/session';
import { colors } from './ui';

/**
 * Estado de sincronización compacto. Va dentro de la tarjeta de resumen,
 * entre «Hoy» y «Este mes», con su espacio reservado, así que aparecer o
 * desaparecer nunca desplaza el resto de la pantalla.
 */
export function SyncBadge() {
  useStoreVersion();
  const { syncState, syncNow, localOnly } = useSession();
  if (localOnly) return null;
  const pending = store.pendingCount();
  let text: string | null = null;
  let color: string = colors.muted;
  let label = '';
  if (syncState === 'offline') {
    text = pending ? `Sin conexión · ${pending}` : 'Sin conexión';
    label = pending ? `Sin conexión. ${pending} cambios se subirán al reconectar` : 'Sin conexión';
    color = colors.warn;
  } else if (syncState === 'error') {
    text = '⚠︎ Reintentar';
    label = 'No se pudo sincronizar. Toca para reintentar. El detalle está en Ajustes.';
    color = colors.danger;
  } else if (syncState === 'syncing') {
    return <ActivityIndicator size="small" color={colors.muted} accessibilityLabel="Sincronizando" />;
  } else if (pending) {
    text = `↑ ${pending}`;
    label = `${pending} cambios pendientes de subir`;
  }
  if (!text) return null;
  return (
    <Pressable onPress={() => void syncNow()} accessibilityLabel={label} hitSlop={8}>
      <Text style={{ color, fontSize: 11, textAlign: 'center' }} numberOfLines={2}>
        {text}
      </Text>
    </Pressable>
  );
}
