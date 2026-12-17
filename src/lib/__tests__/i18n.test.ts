import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatDay, formatRange } from '../dates';
import { durationSummary } from '../events';
import { applyLanguage, categoryName, setDeviceLanguage, t } from '../i18n';
import { EN } from '../i18n.en';
import { FR } from '../i18n.fr';
import { formatMoney, plural } from '../money';

afterEach(() => {
  setDeviceLanguage('es');
  applyLanguage('auto');
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === '__tests__' ? [] : sources(p);
    return /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe('traducción', () => {
  it('español por defecto y variables', () => {
    expect(t('Guardar')).toBe('Guardar');
    expect(t('Te deben {x}', { x: '5' })).toBe('Te deben 5');
  });

  it('inglés elegido o del dispositivo', () => {
    applyLanguage('en');
    expect(t('Guardar')).toBe('Save');
    expect(t('Te deben {x}', { x: '5' })).toBe("You're owed 5");
    expect(plural(3, 'gasto', 'gastos')).toBe('3 expenses');
    expect(categoryName({ name: 'Restaurantes' })).toBe('Restaurants');
    expect(categoryName({ name: 'Mi categoría' })).toBe('Mi categoría');
    // nombres comunes, sin importar mayúsculas, y las traducciones que escribe el usuario
    expect(categoryName({ name: 'Salud' })).toBe('Health');
    expect(categoryName({ name: 'salud' })).toBe('Health');
    expect(categoryName({ name: 'Mi categoría', names: { en: 'My category' } })).toBe('My category');
    expect(categoryName({ name: 'Salud', names: { en: ' ', fr: 'Santé' } })).toBe('Health');
    setDeviceLanguage('en-CA');
    expect(applyLanguage('auto')).toBe('en');
    setDeviceLanguage('es');
    expect(applyLanguage('auto')).toBe('es');
  });

  it('fechas, importes y duraciones en inglés', () => {
    applyLanguage('en');
    expect(formatDay('2026-12-13')).toBe('Sun, Dec 13, 2026');
    expect(formatRange('2026-12-01', '2026-12-16')).toBe('Dec 1–16, 2026');
    expect(formatMoney(1234.5, 'EUR')).toBe('€1,234.50');
    expect(formatMoney(-3, 'JPY')).toBe('-3.00 JPY');
    expect(durationSummary('2026-12-01', '2026-12-16')).toBe('16 days (15 nights) · 2 weeks and 2 days');
  });

  it('francés: textos, fechas e importes', () => {
    applyLanguage('fr');
    expect(t('Guardar')).toBe('Enregistrer');
    expect(plural(1, 'gasto', 'gastos')).toBe('1 dépense');
    expect(categoryName({ name: 'Mercado' })).toBe('Épicerie');
    expect(categoryName({ name: 'Mi categoría', names: { en: 'My category', fr: 'Ma catégorie' } })).toBe('Ma catégorie');
    expect(formatDay('2026-12-13')).toBe('dim. 13 déc. 2026');
    expect(formatRange('2026-12-01', '2026-12-16')).toBe('1–16 déc. 2026');
    expect(durationSummary('2026-12-01', '2026-12-16')).toBe('16 jours (15 nuits) · 2 semaines et 2 jours');
    setDeviceLanguage('fr-CA');
    expect(applyLanguage('auto')).toBe('fr');
  });

  it('inglés y francés traducen los mismos textos', () => {
    expect(Object.keys(FR).sort()).toEqual(Object.keys(EN).sort());
  });

  it('cada texto marcado tiene traducción al inglés', () => {
    const root = join(__dirname, '..', '..');
    const missing = new Set<string>();
    for (const file of sources(root)) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) {
        const key = m[1].replace(/\\'/g, "'");
        if (!(key in EN)) missing.add(`${file}: ${key}`);
      }
      for (const m of src.matchAll(/\bplural\([^,]+,\s*'([^']*)',\s*'([^']*)'\)/g))
        for (const key of [m[1], m[2]]) if (!(key in EN)) missing.add(`${file}: ${key}`);
    }
    expect([...missing]).toEqual([]);
  });
});
