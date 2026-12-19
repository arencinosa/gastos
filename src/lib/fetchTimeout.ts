/**
 * `fetch` con tiempo límite. Sin él, una red que no responde (mala cobertura,
 * wifi con portal de acceso) deja la petición colgada para siempre: la
 * sincronización se queda en «Sincronizando…» y no vuelve a intentarlo hasta
 * reiniciar la app.
 */
import { t } from './i18n';

export class FetchTimeoutError extends Error {
  /**
   * Es una cancelación: supabase-js reintenta hasta 3 veces las lecturas que fallan, pero no las canceladas. Sin
   * esto, cada consulta sin respuesta esperaba 4 × 45 s y una sincronización sin red tardaba más de 3 minutos (y
   * cerrar sesión, que la espera, también).
   */
  readonly code = 'ABORT_ERR';
  constructor(ms: number) {
    super(t('Sin respuesta del servidor en {n} s', { n: Math.round(ms / 1000) }));
    this.name = 'FetchTimeoutError';
  }
}

export function fetchWithTimeout(ms: number, base: typeof fetch = (...args) => fetch(...args)): typeof fetch {
  return (input, init) => {
    const ctrl = new AbortController();
    const outer = init?.signal;
    if (outer) {
      if (outer.aborted) ctrl.abort();
      else outer.addEventListener('abort', () => ctrl.abort(), { once: true });
    }
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        ctrl.abort();
        reject(new FetchTimeoutError(ms));
      }, ms);
    });
    const request = base(input, { ...init, signal: ctrl.signal }).catch((e: unknown) => {
      throw timedOut ? new FetchTimeoutError(ms) : e;
    });
    // Promise.race: aunque el motor no respete la señal de cancelación, la espera termina
    return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
  };
}
