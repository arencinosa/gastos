import { router } from 'expo-router';

/** Pestañas principales, en el orden del menú. */
export const TABS = [
  { href: '/', name: 'index', label: 'Gastos', icon: 'receipt' },
  { href: '/events', name: 'events', label: 'Eventos', icon: 'luggage' },
  { href: '/groups', name: 'groups', label: 'Grupos', icon: 'users' },
  { href: '/balances', name: 'balances', label: 'Balances', icon: 'chart' },
  { href: '/settings', name: 'settings', label: 'Ajustes', icon: 'settings' },
] as const;

export type TabHref = (typeof TABS)[number]['href'];

type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/**
 * Vista «padre» de una pantalla anidada: adonde lleva la flecha de volver
 * cuando no hay historial (p. ej. tras recargar la página en la web).
 */
export function parentHref(routeName: string, params: Params = {}): string {
  const event = one(params.event);
  const group = one(params.group);
  switch (routeName) {
    case 'scans':
      return '/';
    case 'expense/[id]':
      if (event) return `/event/${event}`;
      if (group) return `/group/${group}`;
      return '/';
    case 'event/[id]':
      return '/events';
    case 'group/[id]':
    case 'join':
      return '/groups';
    case 'projection':
      return '/balances';
    case 'breakdown':
      return event ? `/event/${event}` : '/balances';
    case 'report':
      return '/reports';
    case 'reports':
    case 'goals':
      return '/balances';
    case 'bank/review':
    case 'bank/rules':
      return '/bank';
    default:
      // categorías, bancos y tarjetas y otras páginas de ajustes
      return '/settings';
  }
}

/** Pestaña del menú que corresponde a una ruta (las anidadas marcan la de su padre). */
export function tabFor(pathname: string): TabHref {
  const path = pathname.replace(/\/+$/, '') || '/';
  const first = path.split('/')[1] ?? '';
  switch (first) {
    case '':
    case 'expense':
    case 'scans':
      return '/';
    case 'events':
    case 'event':
      return '/events';
    case 'groups':
    case 'group':
    case 'join':
      return '/groups';
    case 'balances':
    case 'breakdown':
    case 'projection':
    case 'report':
    case 'reports':
    case 'goals':
      return '/balances';
    default:
      return '/settings';
  }
}

/** Vuelve atrás; si no hay historial (página recargada o enlace directo), va a la vista padre. */
export function goBack(fallback: string): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}
