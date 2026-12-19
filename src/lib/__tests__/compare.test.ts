import { afterEach, describe, expect, it } from 'vitest';
import { changeOf, deltaOf, previousMonthRange } from '../compare';
import { addMonths, formatShortRange, monthDays } from '../dates';
import { applyLanguage } from '../i18n';

afterEach(() => {
  applyLanguage('es');
});

describe('comparar con el mes anterior', () => {
  it('el mismo tramo del mes anterior', () => {
    expect(previousMonthRange('2026-12-14')).toEqual({ from: '2026-11-01', to: '2026-11-14' });
    // enero se compara con diciembre del año anterior
    expect(previousMonthRange('2027-01-05')).toEqual({ from: '2026-12-01', to: '2026-12-05' });
    // si el mes anterior es más corto, hasta su último día
    expect(previousMonthRange('2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(previousMonthRange('2028-03-30')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('variación', () => {
    expect(changeOf(112, 100)).toBeCloseTo(0.12);
    expect(changeOf(50, 100)).toBe(-0.5);
    expect(changeOf(10, 0)).toBeNull();
  });

  it('texto de la diferencia', () => {
    expect(deltaOf(112, 100)?.text).toBe('▲ 12%');
    expect(deltaOf(95, 100)?.text).toBe('▼ 5%');
    expect(deltaOf(100.2, 100)?.text).toBe('=');
    expect(deltaOf(10, 0)?.text).toBe('nuevo');
    expect(deltaOf(0, 0)).toBeNull();
    // el periodo anterior tuvo más reembolsos que gastos: ni porcentaje ni «nuevo»
    expect(deltaOf(50, -209.73)).toBeNull();
    expect(deltaOf(0, 80)?.text).toBe('▼ 100%');
    expect(deltaOf(112, 100)?.label).toBe('12% más que en el periodo anterior');
  });

  it('tramo corto en cada idioma', () => {
    expect(formatShortRange('2026-11-01', '2026-11-14')).toBe('1–14 nov');
    expect(formatShortRange('2026-11-01', '2026-11-01')).toBe('1 nov');
    applyLanguage('en');
    expect(formatShortRange('2026-11-01', '2026-11-14')).toBe('Nov 1–14');
    expect(deltaOf(10, 0)?.text).toBe('new');
    applyLanguage('fr');
    expect(formatShortRange('2026-11-01', '2026-11-14')).toBe('1–14 nov.');
  });
});

describe('meses para el selector de Gastos', () => {
  it('avanza y retrocede cruzando años', () => {
    expect(addMonths('2026-12', -1)).toBe('2026-11');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
  });

  it('el mes en curso llega hasta hoy; los pasados, hasta su último día', () => {
    expect(monthDays('2026-12', '2026-12-17')).toEqual({ from: '2026-12-01', to: '2026-12-17' });
    expect(monthDays('2026-02', '2026-12-17')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthDays('2024-02', '2026-12-17')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  });
});
