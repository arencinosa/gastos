import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { t } from './i18n';

/**
 * Notificaciones locales: se generan en el dispositivo, porque el servidor no
 * puede leer los gastos (cifrado de extremo a extremo). En el móvil usan
 * expo-notifications; en la web, notify.web.ts.
 */

const CHANNEL = 'limits';
let configured = false;

function configure() {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android')
    void Notifications.setNotificationChannelAsync(CHANNEL, {
      name: t('Límites de gasto'),
      importance: AndroidImportance.DEFAULT,
    }).catch(() => undefined);
}

export type NotifyPermission = 'granted' | 'denied' | 'default' | 'unsupported';

/** Estado del permiso de notificaciones en este dispositivo. */
export async function notifyPermission(): Promise<NotifyPermission> {
  try {
    configure();
    const cur = await Notifications.getPermissionsAsync();
    return cur.granted ? 'granted' : cur.canAskAgain ? 'default' : 'denied';
  } catch {
    return 'unsupported';
  }
}

/** Pide permiso para avisar (una vez). Devuelve si se puede notificar. */
export async function requestNotifyPermission(): Promise<boolean> {
  try {
    configure();
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    if (!cur.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Muestra una notificación ahora. onOpen solo se usa en la web (en el móvil, ver onNotificationOpen). */
export async function notify(title: string, body: string, data: Record<string, string>, _onOpen?: () => void): Promise<boolean> {
  try {
    configure();
    if (!(await Notifications.getPermissionsAsync()).granted) return false;
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
    });
    return true;
  } catch {
    return false;
  }
}

/** Llama a onOpen con los datos de la notificación que se toque (móvil). */
export function onNotificationOpen(onOpen: (data: Record<string, unknown>) => void): () => void {
  configure();
  const sub = Notifications.addNotificationResponseReceivedListener((r) => onOpen(r.notification.request.content.data ?? {}));
  return () => sub.remove();
}
