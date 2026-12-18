/**
 * Mensaje de error para mostrar a quien usa la app. Los errores técnicos (de red, del servidor, excepciones de Java
 * o JavaScript) no se enseñan tal cual: dicen más de lo que hace falta (nombres de servidor, clases internas) y no
 * ayudan a saber qué hacer. Los mensajes propios de la app, ya escritos para el usuario, se dejan como están.
 */
import { t } from './i18n';

const NETWORK =
  /fetch failed|failed to fetch|network ?(request failed|error)|unknownhost|unable to resolve host|no address associated|timeout|timed out|sin respuesta del servidor|econn|enotfound|socket|connectexception|authretryablefetcherror|load failed/i;
const SERVER = /\b5\d\d\b|internal server error|bad gateway|service unavailable|gateway time/i;
const TECHNICAL = /exception|\b(type|reference|syntax|range)error\b|java\.|kotlin\.|undefined is not|null is not|cannot read propert|unexpected token|json/i;

function rawMessage(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

/** El texto de un error, listo para el usuario. */
export function userError(e: unknown): string {
  const raw = rawMessage(e);
  if (NETWORK.test(raw)) return t('No hay conexión con el servidor. Verifica tu conexión a internet e inténtalo de nuevo.');
  if (SERVER.test(raw)) return t('El servidor no está disponible ahora. Inténtalo de nuevo en unos minutos.');
  if (TECHNICAL.test(raw)) return t('Algo salió mal. Inténtalo de nuevo.');
  return e instanceof Error ? e.message : raw;
}
