import { ActivityIndicator, Pressable } from 'react-native';
import { Text } from './Text';
import { store, useStoreVersion } from '../lib/db';
import { useSession } from '../lib/session';
import { colors } from './ui';
import { t } from '../lib/i18n';
import { fs } from '../lib/theme';
import { InlineIcon, type IconName } from './Icon';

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
  let icon: IconName | null = null;
  if (syncState === 'offline') {
    text = pending ? `${t('Sin conexión')} · ${pending}` : t('Sin conexión');
    label = pending === 1 ? t('Sin conexión. 1 cambio se subirá al reconectar') : pending ? t('Sin conexión. {n} cambios se subirán al reconectar', { n: pending }) : t('Sin conexión');
    color = colors.warn;
  } else if (syncState === 'error') {
    text = t('Reintentar');
    icon = 'alert';
    label = t('No se pudo sincronizar. Toca para reintentar. El detalle está en Ajustes.');
    color = colors.danger;
  } else if (syncState === 'syncing') {
    return <ActivityIndicator size="small" color={colors.muted} accessibilityLabel={t('Sincronizando')} />;
  } else if (pending) {
    text = String(pending);
    icon = 'upload';
    label = pending === 1 ? t('1 cambio pendiente de subir') : t('{n} cambios pendientes de subir', { n: pending });
  }
  if (!text) return null;
  return (
    <Pressable onPress={() => void syncNow()} accessibilityLabel={label} hitSlop={8}>
      <Text style={{ color, fontSize: fs.xs, textAlign: 'center' }} numberOfLines={2}>
        {icon ? (
          <>
            <InlineIcon name={icon} size={12} color={color} />{' '}
          </>
        ) : null}
        {text}
      </Text>
    </Pressable>
  );
}
