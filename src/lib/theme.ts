/**
 * Tema claro / oscuro. Por defecto se sigue el del sistema (o del navegador);
 * en Ajustes se puede fijar uno. `colors` es un único objeto que se actualiza
 * en su sitio al cambiar de tema, así que las pantallas solo tienen que
 * volver a pintarse (useStoreVersion ya lo hace al cambiar el tema).
 */

export type ThemePref = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

export const THEMES: { key: ThemePref; label: string }[] = [
  { key: 'system', label: 'Automático' },
  { key: 'light', label: 'Claro' },
  { key: 'dark', label: 'Oscuro' },
];

export const LIGHT = {
  bg: '#F5F6F8',
  card: '#FFFFFF',
  text: '#1B1F24',
  muted: '#6B7280',
  border: '#E3E6EA',
  primary: '#1F6FEB',
  primarySoft: '#E7F0FE',
  danger: '#C62828',
  warn: '#B26A00',
  ok: '#2E7D32',
  /** Avisos flotantes (pistas y avisos de límites). */
  toast: '#1B1F24F2',
  toastBorder: '#1B1F24F2',
  /** Fondo detrás de una hoja o diálogo. */
  backdrop: '#0006',
};

export type Palette = typeof LIGHT;

export const DARK: Palette = {
  bg: '#0F1216',
  card: '#1A1E24',
  text: '#E6E8EB',
  muted: '#9AA3AF',
  border: '#2E343C',
  primary: '#4A8CF0',
  primarySoft: '#1B2C47',
  danger: '#EF6461',
  warn: '#E2A33B',
  ok: '#5DBB63',
  toast: '#2B3139F5',
  toastBorder: '#454D58',
  backdrop: '#000A',
};

/** Colores del tema en uso (se cambian en su sitio con applyTheme). */
export const colors: Palette = { ...LIGHT };

let scheme: Scheme = 'light';
let version = 0;
const listeners = new Set<() => void>();

export function resolveScheme(pref: ThemePref | null | undefined, system: string | null | undefined): Scheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return system === 'dark' ? 'dark' : 'light';
}

/**
 * Aplica el tema antes de pintar. Devuelve true si cambió; entonces hay que
 * avisar con notifyTheme() (fuera del render) para que se repinte todo lo
 * que no se pinta de nuevo por sí solo.
 */
export function applyTheme(pref: ThemePref | null | undefined, system: string | null | undefined): boolean {
  const next = resolveScheme(pref, system);
  if (next === scheme) return false;
  scheme = next;
  Object.assign(colors, next === 'dark' ? DARK : LIGHT);
  version++;
  return true;
}

export function currentScheme(): Scheme {
  return scheme;
}

export function notifyTheme(): void {
  for (const l of listeners) l();
}

export function subscribeTheme(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const getThemeVersion = (): number => version;

/** Estilos que dependen de los colores: se recalculan solo al cambiar de tema. */
export function themed<T>(make: (c: Palette) => T): () => T {
  let cached: T | null = null;
  let at = -1;
  return () => {
    if (at !== version || cached === null) {
      cached = make(colors);
      at = version;
    }
    return cached;
  };
}
