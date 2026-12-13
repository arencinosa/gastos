import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatDay, formatRange } from '../dates';
import { durationSummary } from '../events';
import { applyLanguage, categoryName, setDeviceLanguage, t } from '../i18n';
import { EN } from '../i18n.en';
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
