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
  bg: '#F6F7F9',
  card: '#FFFFFF',
  text: '#0F172A',
  muted: '#5B6474',
  border: '#E6E8EC',
  /** El azul del logo, un punto más oscuro para que el texto azul se lea sobre el fondo. */
  primary: '#1D6AE0',
  primarySoft: '#E8F0FD',
  danger: '#C62828',
  warn: '#A15F00',
  ok: '#15803D',
  /** Avisos flotantes (pistas y avisos de límites). */
  toast: '#1B1F24F2',
  toastBorder: '#1B1F24F2',
  /** Fondo detrás de una hoja o diálogo. */
  backdrop: '#0006',
};

export type Palette = typeof LIGHT;

export const DARK: Palette = {
  bg: '#0B0F14',
  card: '#151A21',
  text: '#E6E9EE',
  muted: '#98A2B3',
  border: '#262D37',
  /** Más claro que en el tema claro: sobre él, el texto va oscuro (ver onColor). */
  primary: '#6B9BF2',
  primarySoft: '#1A2A44',
  danger: '#F47171',
  warn: '#E2A33B',
  ok: '#4ADE80',
  toast: '#2B3139F5',
  toastBorder: '#454D58',
  backdrop: '#000A',
};

/**
 * Escala tipográfica: los únicos tamaños de letra de la app. Así los textos
 * del mismo nivel se ven iguales en todas las pantallas.
 */
export const fs = {
  /** Notas al pie, pestañas, etiquetas pequeñas. */
  xs: 12,
  /** Texto secundario (subtítulos de una fila, ayudas). */
  sm: 13,
  /** Texto normal. */
  md: 15,
  /** Campos de texto, botones y títulos de sección. */
  lg: 17,
  xl: 20,
  xxl: 24,
  /** Título de pantalla. */
  title: 28,
  /** Importe principal de un resumen. */
  display: 34,
  hero: 48,
} as const;

/** Espaciado: múltiplos de 4. */
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Radios de las esquinas. */
export const radius = { xs: 4, sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** Familias de Inter que se cargan al arrancar (ver app/_layout). */
export const INTER = {
  '400': 'Inter_400Regular',
  '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold',
  '800': 'Inter_800ExtraBold',
} as const;

export type FontWeight = keyof typeof INTER;

/** Normaliza un fontWeight de React Native a uno de los pesos cargados. */
export function weightOf(w: string | number | null | undefined): FontWeight | null {
  if (w == null) return null;
  if (w === 'bold') return '700';
  if (w === 'normal') return '400';
  const n = Number(w);
  if (!Number.isFinite(n)) return null;
  if (n <= 400) return '400';
  if (n >= 800) return '800';
  return String(Math.round(n / 100) * 100) as FontWeight;
}

/** Familia de Inter para un peso y estilo (cursiva) dados. */
export function interFamily(weight: FontWeight, italic: boolean): string {
  return italic ? `${INTER[weight]}_Italic` : INTER[weight];
}

/** Cifras de ancho fijo: los importes quedan alineados en columna. */
export const tabularNums = { fontVariant: ['tabular-nums'] } as const;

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

/** Luminancia relativa (WCAG) de un color #RGB, #RRGGBB o #RRGGBBAA; la transparencia no cuenta. */
export function luminance(hex: string): number {
  let h = hex.replace('#', '');
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join('');
  const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const [r, g, b] = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre dos colores (de 1 a 21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Mezcla un color con otro (t = 0: el primero; t = 1: el segundo). */
export function mix(a: string, b: string, t: number): string {
  const rgb = (hex: string) => {
    let h = hex.replace('#', '');
    if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  };
  const [x, y] = [rgb(a), rgb(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/**
 * Un color de categoría que se distinga sobre las tarjetas del tema en uso:
 * en oscuro se aclara (un azul marino se perdería), en claro se oscurece un
 * amarillo demasiado pálido. Pide 3:1, lo que piden los iconos y gráficos;
 * en oscuro, 4,5:1, porque sobre fondo oscuro los colores medios se apagan.
 */
export function readable(color: string | null | undefined, against: string = colors.card): string {
  if (!color || !/^#[0-9a-f]{3,8}$/i.test(color)) return colors.muted;
  const toward = scheme === 'dark' ? '#FFFFFF' : '#000000';
  let out = color;
  const target = scheme === 'dark' ? 4.5 : 3;
  for (let t = 0.1; contrast(out, against) < target && t <= 1; t += 0.1) out = mix(color, toward, t);
  return out;
}

/** Texto o icono que se lee encima de un fondo de color: blanco o casi negro, el que más contraste. */
export function onColor(bg: string): string {
  return contrast('#FFFFFF', bg) >= contrast('#0B0F14', bg) ? '#FFFFFF' : '#0B0F14';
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
