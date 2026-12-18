import type { SupabaseClient } from '@supabase/supabase-js';

type Auth = Pick<SupabaseClient['auth'], 'signOut' | 'getSession'>;

/**
 * Cierra la sesión de Supabase en este dispositivo.
 *
 * Con el modo por defecto («global») Supabase primero pide al servidor que cierre la sesión y, si no hay red,
 * deja la sesión abierta en el dispositivo: sin conexión no se podía cerrar sesión. Con «local» la sesión del
 * dispositivo se borra antes de la petición, que solo sirve para anularla también en el servidor; si esa petición
 * falla (sin conexión, por ejemplo), el dispositivo ya quedó sin sesión y se da por cerrada. Solo es un fallo si
 * después sigue habiendo una sesión guardada.
 */
export async function signOutDevice(auth: Auth): Promise<{ error: string | null }> {
  const { error } = await auth.signOut({ scope: 'local' });
  if (!error) return { error: null };
  const { data } = await auth.getSession();
  return data.session ? { error: error.message } : { error: null };
}
