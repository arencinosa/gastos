import { hasAutoRate } from './currencies';
import { localDay } from './dates';
import { fetchWithTimeout } from './fetchTimeout';
import { t } from './i18n';

/**
 * Tipos de cambio diarios del Banco Central Europeo vía Frankfurter
 * (gratuito, sin clave, con CORS para la web). Para un día sin publicación
 * (fin de semana, festivo) devuelve el último disponible.
 */
const API = 'https://api.frankfurter.dev/v1';

export function fxKey(day: string, from: string, to: string): string {
  return `${day}:${from}:${to}`;
}

export async function fetchRate(
  day: string,
  from: string,
  to: string,
  fetchFn: typeof fetch = fetchWithTimeout(15_000),
): Promise<number> {
  if (from === to) return 1;
  // el BCE no publica esas monedas: no se pregunta a la red (se escriben a mano)
  for (const c of [from, to]) if (!hasAutoRate(c)) throw new Error(t('Sin conversión automática para {c}', { c }));
  const today = localDay(new Date());
  const path = day >= today ? 'latest' : day;
  const res = await fetchFn(`${API}/${path}?base=${from}&symbols=${to}`);
  if (!res.ok) throw new Error(t('Tipo de cambio no disponible ({s})', { s: res.status }));
  const body = (await res.json()) as { rates?: Record<string, number> };
  const rate = body.rates?.[to];
  if (typeof rate !== 'number') throw new Error(t('Sin tipo de cambio {a}→{b}', { a: from, b: to }));
  return rate;
}
