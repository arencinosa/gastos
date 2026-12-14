/**
 * Traducción de la interfaz. El texto en español es la clave: t('Guardar')
 * devuelve «Save» en inglés y el mismo texto en español. Las variables van
 * entre llaves: t('Te deben {x}', { x: '5 €' }).
 */
import { CATEGORY_EN, EN } from './i18n.en';
import { CATEGORY_FR, FR } from './i18n.fr';

export type Lang = 'es' | 'en' | 'fr';

const DICTS: Record<Exclude<Lang, 'es'>, { text: Record<string, string>; categories: Record<string, string> }> = {
  en: { text: EN, categories: CATEGORY_EN },
  fr: { text: FR, categories: CATEGORY_FR },
};
export type LangPref = 'auto' | Lang;

export const LANGUAGES: { key: LangPref; label: string }[] = [
  { key: 'auto', label: 'Automático' },
  { key: 'es', label: 'Español' },
  { key: 'en', label: 'English' },
  { key: 'fr', label: 'Français' },
];

let device: Lang = 'es';
let current: Lang = 'es';

/** Idioma del dispositivo (código ISO 639-1, p. ej. "en"). */
export function setDeviceLanguage(code: string | null | undefined): void {
  const c = code?.toLowerCase() ?? '';
  device = c.startsWith('es') ? 'es' : c.startsWith('fr') ? 'fr' : c ? 'en' : 'es';
}

export function applyLanguage(pref: LangPref | null | undefined): Lang {
  current = !pref || pref === 'auto' ? device : pref;
  return current;
}

export function lang(): Lang {
  return current;
}

export function t(text: string, vars?: Record<string, string | number | null | undefined>): string {
  const out = current === 'es' ? text : (DICTS[current].text[text] ?? text);
  if (!vars) return out;
  return out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k] ?? '') : m));
}

/**
 * Nombre visible de una categoría: las que conservan el nombre por defecto
 * se muestran traducidas; las que el usuario renombró, tal cual.
 */
export function categoryName(c: { name: string }): string {
  return current === 'es' ? c.name : (DICTS[current].categories[c.name] ?? c.name);
}
