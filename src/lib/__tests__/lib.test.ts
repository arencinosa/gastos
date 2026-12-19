import { describe, expect, it } from 'vitest';
import { computeBalance, filterExpenses } from '../balances';
import { csvCell, expensesToCsv } from '../csv';
import { addDays, combineLocal, isValidDay, localDay } from '../dates';
import { suggestEvent } from '../events';
import { mergeRow } from '../merge';
import { normalizeMerchant } from '../merchants';
import { formatMoney, parseAmount, round2, toBase } from '../money';
import { cat, ev, exp, mer } from './helpers';

describe('money', () => {
  it('parsea importes con coma o punto', () => {
    expect(parseAmount('12,50')).toBe(12.5);
    expect(parseAmount('12.5')).toBe(12.5);
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('1,234.56')).toBe(1234.56);
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });
  it('separadores de miles sin decimales: tres cifras tras el separador son miles', () => {
    expect(parseAmount('1.000')).toBe(1000);
    expect(parseAmount('1,234')).toBe(1234);
    expect(parseAmount('12.345.678')).toBe(12345678);
    expect(parseAmount('-1.000')).toBe(-1000);
    expect(parseAmount('1.000,5')).toBe(1000.5);
    // grupos mal formados o mezclados siguen sin valer
    expect(parseAmount('1.00.000')).toBeNull();
    expect(parseAmount('1.000,000')).toBeNull();
    expect(parseAmount('1,2345')).toBeNull();
    // en porcentajes no hay miles: «33.333» no es 33 333
    expect(parseAmount('33.333', { grouping: false })).toBeNull();
    expect(parseAmount('33,5', { grouping: false })).toBe(33.5);
  });
  it('redondea igual los negativos', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(-0.125)).toBe(-0.13);
    expect(Object.is(round2(-0.001), 0)).toBe(true);
  });
  it('convierte a moneda principal', () => {
    expect(toBase(10, 'USD', 'CAD', 1.3712)).toBe(13.71);
    expect(toBase(10, 'CAD', 'CAD', null)).toBe(10);
    expect(toBase(10, 'USD', 'CAD', null)).toBeNull();
  });
  it('formatea', () => {
    expect(formatMoney(1234.5, 'CAD')).toBe('1 234,50 $');
    expect(formatMoney(-3, 'USD')).toBe('-3,00 US$');
    // lo que redondea a cero no lleva signo
    expect(formatMoney(-0.004, 'EUR')).toBe('0,00 €');
    expect(formatMoney(-0.4, 'EUR', { whole: true })).toBe('0 €');
    expect(formatMoney(-0.6, 'EUR', { whole: true })).toBe('-1 €');
  });
});

describe('dates', () => {
  it('días locales', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(isValidDay('2026-02-30')).toBe(false);
    // 23:30 en Toronto ya es otro día en UTC, pero el día local se mantiene
    expect(localDay(combineLocal('2026-03-10', '23:30'))).toBe('2026-03-10');
  });
});

describe('merchants', () => {
  it('normaliza variantes', () => {
    expect(normalizeMerchant('MERCADONA 1234')).toBe('mercadona');
    expect(normalizeMerchant('Mercadoná')).toBe('mercadona');
    expect(normalizeMerchant('TIM HORTONS #4521')).toBe('tim hortons');
    expect(normalizeMerchant("McDonald's")).toBe("mcdonald's");
  });
});

describe('events', () => {
  it('sugiere el evento más específico que contiene el día', () => {
    const events = [ev('a', 'Año sabático', '2026-01-01', '2026-12-31'), ev('b', 'Cuba', '2026-03-05', '2026-03-15')];
    expect(suggestEvent(events, '2026-03-10')?.id).toBe('b');
    expect(suggestEvent(events, '2026-04-01')?.id).toBe('a');
    expect(suggestEvent(events, '2027-01-01')).toBeNull();
  });
});

describe('balances', () => {
  const lookups = {
    categories: new Map([['c1', cat('c1', 'Comida')], ['c2', cat('c2', 'Transporte')]]),
    merchants: new Map([['m1', mer('m1', 'IGA', 'iga')], ['m2', mer('m2', 'IGA 123', 'iga')]]),
    events: new Map([['e1', ev('e1', 'Cuba', '2026-03-05', '2026-03-15')]]),
  };
  const expenses = [
    exp('x1', { category_id: 'c1', merchant_id: 'm1', amount_base: 20, spent_at: '2026-03-10T15:00:00Z', event_id: 'e1' }),
    exp('x2', { category_id: 'c1', merchant_id: 'm2', amount_base: 5, spent_at: '2026-03-11T15:00:00Z', event_id: 'e1' }),
    exp('x3', { category_id: 'c2', amount_base: 100, spent_at: '2026-01-20T15:00:00Z', event_id: 'e1' }), // reserva
    exp('x4', { category_id: 'c2', amount: 10, currency: 'USD', amount_base: null, fx_rate: null }),
    exp('x5', { amount_base: 7, deleted_at: '2026-03-12T00:00:00Z' }),
    exp('x6', { amount_base: 3, spent_at: '2026-04-02T15:00:00Z', country: 'Cuba', country_code: 'CU', city: 'La Habana' }),
  ];

  it('agrupa por categoría y excluye borrados y sin convertir', () => {
    const r = computeBalance(expenses, 'category', lookups);
    expect(r.total).toBe(128);
    expect(r.unconverted).toBe(1);
    expect(r.rows.map((x) => [x.label, x.total])).toEqual([
      ['Transporte', 100],
      ['Comida', 25],
      ['Sin categoría', 3],
    ]);
  });
  it('une variantes del mismo comercio', () => {
    const r = computeBalance(expenses, 'merchant', lookups);
    expect(r.rows.find((x) => x.key === 'iga')?.total).toBe(25);
  });
  it('separa antes, durante y después de un evento', () => {
    const r = computeBalance(expenses, 'event_phase', lookups, { eventId: 'e1' });
    expect(r.rows.map((x) => [x.key, x.total])).toEqual([
      ['0', 100],
      ['1', 25],
    ]);
  });
  it('filtra por fechas y por "sin evento"', () => {
    expect(filterExpenses(expenses, { from: '2026-03-01', to: '2026-03-31' }).map((e) => e.id)).toEqual(['x1', 'x2', 'x4']);
    expect(filterExpenses(expenses, { eventId: 'none' }).map((e) => e.id)).toEqual(['x4', 'x6']);
  });
  it('agrupa por mes y ciudad', () => {
    expect(computeBalance(expenses, 'month', lookups).rows.map((x) => x.key)).toEqual(['2026-04', '2026-03', '2026-01']);
    expect(computeBalance(expenses, 'city', lookups).rows[0].label).toBe('Montreal, Canadá');
  });
});

describe('csv', () => {
  it('escapa comas, comillas y saltos de línea', () => {
    const csv = expensesToCsv([exp('x1', { note: 'cena, "rica"\nsí' })], {
      categories: new Map(), merchants: new Map(), events: new Map(),
    });
    expect(csv.startsWith('﻿fecha,hora,nombre,importe')).toBe(true);
    expect(csv).toContain('"cena, ""rica""\nsí"');
    expect(csv.split('\r\n')[1].startsWith('2026-03-10,11:00,,10.00,CAD,1,10.00,CAD')).toBe(true);
  });
  it('los textos que parecen fórmulas se exportan como texto; los importes negativos, como números', () => {
    const l = { categories: new Map(), merchants: new Map(), events: new Map() };
    const csv = expensesToCsv(
      [exp('x1', { name: '=HYPERLINK("http://x","clic")', note: '+1+2', merchant_name: '@SUM(A1)', amount: -12.5, amount_base: -12.5 })],
      l,
    );
    const row = csv.split('\r\n')[1];
    expect(row).toContain(`"'=HYPERLINK(""http://x"",""clic"")"`);
    expect(row).toContain(",'+1+2,");
    expect(row).toContain(",'@SUM(A1),");
    expect(row).toContain(',-12.50,CAD,');
    expect(csvCell('-cena')).toBe("'-cena");
    expect(csvCell('-3.5')).toBe('-3.5');
    expect(csvCell('\tx')).toBe("'\tx");
  });
});

describe('merge', () => {
  const local = exp('x', { updated_at: '2026-03-10T12:00:00.000Z', amount: 1 });
  const remoteOld = exp('x', { updated_at: '2026-03-10T11:00:00+00:00', amount: 2 });
  const remoteNew = exp('x', { updated_at: '2026-03-10T13:00:00+00:00', amount: 3 });
  it('conserva la edición local pendiente si es más reciente', () => {
    expect(mergeRow(local, true, remoteOld)).toEqual({ row: local, dirty: true });
  });
  it('acepta la remota si es más reciente o la local no tiene cambios', () => {
    expect(mergeRow(local, true, remoteNew).row.amount).toBe(3);
    expect(mergeRow(local, false, remoteOld).row.amount).toBe(2);
  });
});
