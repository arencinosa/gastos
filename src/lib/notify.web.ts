/**
 * Notificaciones en la web: API Notification del navegador. Versión aparte
 * para no cargar expo-notifications, que en la web no hace falta.
 */

type WebNotificationApi = {
  permission: 'default' | 'granted' | 'denied';
  requestPermission(): Promise<string>;
  new (title: string, opts?: { body?: string; tag?: string }): { onclick: (() => void) | null };
};

const api = (): WebNotificationApi | null =>
  typeof globalThis !== 'undefined' && 'Notification' in globalThis
    ? ((globalThis as Record<string, unknown>).Notification as WebNotificationApi)
    : null;

export type NotifyPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export async function notifyPermission(): Promise<NotifyPermission> {
  const N = api();
  return N ? N.permission : 'unsupported';
}

export async function requestNotifyPermission(): Promise<boolean> {
  try {
    const N = api();
    if (!N) return false;
    if (N.permission === 'default') await N.requestPermission();
    return N.permission === 'granted';
  } catch {
    return false;
  }
}

export async function notify(
  title: string,
  body: string,
  data: Record<string, string>,
  onOpen?: () => void,
  _channel?: 'limits' | 'groups' | 'reports',
): Promise<boolean> {
  try {
    const N = api();
    if (!N || N.permission !== 'granted') return false;
    const n = new N(title, { body, tag: data.key });
    n.onclick = () => onOpen?.();
    return true;
  } catch {
    return false;
  }
}

export function onNotificationOpen(_onOpen: (data: Record<string, unknown>) => void): () => void {
  return () => undefined;
}
