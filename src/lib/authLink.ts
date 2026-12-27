/**
 * Enlaces de los correos de la cuenta (confirmarla, contraseña nueva). Supabase los comprueba en su servidor y después
 * abre la app con el resultado detrás de `#`: los datos de la sesión o un error.
 */
export interface AuthLink {
  /** signup, recovery…; null si no lo dice (pasa con los errores). */
  type: string | null;
  error: boolean;
  accessToken: string | null;
  refreshToken: string | null;
}

/** Qué avisar en la pantalla de entrada: `invalid`, el enlace no sirvió (caducado o ya usado). */
export type LinkNotice = 'invalid' | 'confirmed' | 'opening';

/** Lee el resultado de un enlace del correo; null si la dirección no es de uno. */
export function parseAuthLink(url: string | null | undefined): AuthLink | null {
  const at = url?.indexOf('#') ?? -1;
  if (!url || at < 0) return null;
  const p = new URLSearchParams(url.slice(at + 1));
  const error = p.has('error') || p.has('error_description');
  const accessToken = p.get('access_token');
  if (!error && !accessToken) return null;
  return { type: p.get('type'), error, accessToken, refreshToken: p.get('refresh_token') };
}
