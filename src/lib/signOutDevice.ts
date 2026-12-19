import type { SupabaseClient } from '@supabase/supabase-js';

type Auth = Pick<SupabaseClient['auth'], 'signOut' | 'getSession' | 'onAuthStateChange'>;

/**
 * Cierra la sesión de Supabase en este dispositivo.
 *
 * Con el modo por defecto («global») Supabase primero pide al servidor que cierre la sesión y, si no hay red,
 * deja la sesión abierta en el dispositivo: sin conexión no se podía cerrar sesión. Con «local» la sesión del
 * dispositivo se borra antes de la petición, que solo sirve para anularla también en el servidor.
 *
 * No se espera a esa petición: sin conexión tarda hasta el tiempo límite (45 s), y mientras tanto la app ya
 * muestra la pantalla de entrada. Quien entrara en ese rato perdería lo recién cargado al terminar el cierre.
 * Basta con que la sesión del dispositivo se haya borrado (evento SIGNED_OUT); la petición sigue por su cuenta.
 * Solo es un fallo si la llamada termina con error y la sesión sigue guardada.
 */
export async function signOutDevice(auth: Auth): Promise<{ error: string | null }> {
  let unsubscribe = () => {};
  const signedOut = new Promise<'out'>((resolve) => {
    const { data } = auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') resolve('out');
    });
    unsubscribe = () => data.subscription.unsubscribe();
  });
  const request = auth.signOut({ scope: 'local' });
  try {
    const first = await Promise.race([request, signedOut]);
    if (first === 'out') {
      void request.catch(() => undefined);
      return { error: null };
    }
    if (!first.error) return { error: null };
    const { data } = await auth.getSession();
    return data.session ? { error: first.error.message } : { error: null };
  } finally {
    unsubscribe();
  }
}
