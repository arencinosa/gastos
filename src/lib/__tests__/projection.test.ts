import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import {
  actualByMonth,
  buildHistory,
  endOfMonthAfter,
  forecastMonth,
  historyFrom,
  monthlyModel,
  project,
  weeklyModel,
  yearlyModel,
  type HistoryItem,
} from '../projection';
import { exp } from './helpers';

const item = (day: string, value: number, key = 'c1', oneOff = false): HistoryItem => ({ day, key, value, oneOff });

/** Un gasto cada día entre from y to (incluidos). */
function daily(from: string, to: string, value: (day: string) => number, key = 'c1'): HistoryItem[] {
  const out: HistoryItem[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const v = value(d);
    if (v) out.push(item(d, v, key));
  }
  return out;
}

const weekday = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

describe('historial', () => {
  it('ignora ingresos, transferencias, borrados y sin tipo de cambio; reparte los de varios días', () => {
    const h = buildHistory(
      [
        exp('a', { spent_at: '2026-03-10T12:00:00', amount_base: 30, amount: 30, spread_days: 3 }),
        exp('b', { spent_at: '2026-03-10T12:00:00', amount_base: 5, category_id: 'sal' }),
        exp('c', { spent_at: '2026-03-10T12:00:00', transfer_to: 'u2' }),
        exp('d', { spent_at: '2026-03-10T12:00:00', deleted_at: '2026-03-11T00:00:00Z' }),
        exp('e', { spent_at: '2026-03-10T12:00:00', amount_base: null }),
        exp('f', { spent_at: '2026-03-11T12:00:00', amount_base: 100, exclude_from_average: true }),
      ],
      (e) => e.amount_base,
      (e) => e.category_id ?? '',
      (e) => e.category_id === 'sal',
    );
    expect(h.start).toBe('2026-03-10');
    expect(h.all.get('2026-03-10')!.get('')).toBe(10);
    expect(h.all.get('2026-03-11')!.get('')).toBe(110);
    expect(h.regular.get('2026-03-11')!.get('')).toBe(10);
    expect(h.all.get('2026-03-12')!.get('')).toBe(10);
  });
});

describe('patrón semanal', () => {
  it('repite el promedio de cada día de la semana', () => {
    // 10 cada día laborable y 50 los sábados, durante más de 8 semanas
    const h = historyFrom(daily('2026-09-01', '2026-12-13', (d) => (weekday(d) === 6 ? 50 : weekday(d) === 0 ? 0 : 10)));
    const m = weeklyModel(h, '2026-12-14')!;
    expect(m.basis.units).toBe(8);
    expect(m.forDay('2026-12-19').get('c1')).toBeCloseTo(50); // sábado
    expect(m.forDay('2026-12-20').get('c1') ?? 0).toBeCloseTo(0); // domingo
    expect(m.forDay('2026-12-15').get('c1')).toBeCloseTo(10);
    // del martes 15 al domingo 20: 4 laborables + sábado
    const p = project(h, 'week', '2026-12-14', '2026-12-20')!;
    expect(p.total).toBe(90);
  });

  it('necesita al menos dos semanas', () => {
    expect(weeklyModel(historyFrom([item('2026-12-05', 10)]), '2026-12-14')).toBeNull();
    expect(weeklyModel(historyFrom([item('2026-11-29', 10)]), '2026-12-14')).not.toBeNull();
    expect(weeklyModel(historyFrom([]), '2026-12-14')).toBeNull();
  });

  it('no repite los gastos fuera del promedio', () => {
    const h = historyFrom([...daily('2026-10-01', '2026-12-13', () => 7), item('2026-12-01', 900, 'c1', true)]);
    expect(weeklyModel(h, '2026-12-14')!.forDay('2026-12-15').get('c1')).toBeCloseTo(7);
  });
});

describe('patrón mensual', () => {
  it('repite los gastos de cada día del mes (p. ej. el alquiler del día 1)', () => {
    const items = [
      ...['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((m) => item(`${m}-01`, 1000, 'rent')),
      ...daily('2026-06-01', '2026-12-13', () => 20, 'food'),
    ];
    const h = historyFrom(items);
    const m = monthlyModel(h, '2026-12-14')!;
    expect(m.basis).toEqual({ from: '2026-06-01', to: '2026-11-30', units: 6 });
    expect(m.forDay('2027-01-01').get('rent')).toBeCloseTo(1000);
    expect(m.forDay('2027-01-02').get('rent') ?? 0).toBe(0);
    const p = project(h, 'month', '2026-12-14', endOfMonthAfter('2026-12-14', 1))!;
    expect(p.byMonth.get('2026-12')).toBeCloseTo(17 * 20, 0); // días 15 a 31 (el 31, solo de los meses que lo tienen)
    expect(p.byMonth.get('2027-01')).toBeCloseTo(1000 + 31 * 20, 0);
    expect(p.byKey[0][0]).toBe('rent');
  });

  it('el día 31 se promedia solo entre los meses que lo tienen', () => {
    const h = historyFrom([...daily('2026-09-01', '2026-11-30', () => 1), item('2026-10-31', 300)]);
    const m = monthlyModel(h, '2026-12-14')!;
    expect(m.forDay('2026-12-31').get('c1')).toBeCloseTo(301);
    expect(m.forDay('2026-12-30').get('c1')).toBeCloseTo(1);
  });

  it('no usa un mes empezado a mitad', () => {
    expect(monthlyModel(historyFrom([item('2026-11-10', 5)]), '2026-12-14')).toBeNull();
    expect(monthlyModel(historyFrom([item('2026-11-01', 5)]), '2026-12-14')).not.toBeNull();
  });
});

describe('patrón anual', () => {
  it('repite el mismo mes de años anteriores, incluidos los viajes', () => {
    const h = historyFrom([
      ...daily('2025-01-01', '2026-12-13', () => 10),
      item('2025-07-10', 3100, 'trip', true),
    ]);
    const y = yearlyModel(h, '2026-12-14')!;
    expect(y.basis.units).toBe(1);
    expect(y.basis.from).toBe('2025-01-01');
    const p = project(h, 'year', '2026-12-14', endOfMonthAfter('2026-12-14', 7))!;
    // julio de 2025 (con el viaje) y julio de 2026, promediados
    expect(p.byMonth.get('2027-07')).toBeCloseTo((310 + 3100 + 310) / 2, 0);
    expect(p.byMonth.get('2027-06')).toBeCloseTo(300, 0);
    expect(p.filledDays).toBe(0);
  });

  it('el resto de este mes sigue al mismo mes del año pasado', () => {
    const h = historyFrom([...daily('2025-12-01', '2025-12-31', () => 31), ...daily('2026-01-01', '2026-12-13', () => 1)]);
    const p = project(h, 'year', '2026-12-14', endOfMonthAfter('2026-12-14', 0))!;
    expect(p.total).toBeCloseTo(17 * 31, 0);
    expect(p.filledDays).toBe(0);
  });

  it('necesita un mes completo de hace un año', () => {
    expect(yearlyModel(historyFrom(daily('2026-01-01', '2026-12-13', () => 1)), '2026-12-14')).toBeNull();
  });
});

describe('gastado por mes', () => {
  it('suma todo, también los puntuales, y pone 0 en los meses sin gastos', () => {
    const h = historyFrom([item('2026-10-05', 10), item('2026-10-06', 5, 'x', true), item('2026-12-01', 3)]);
    expect([...actualByMonth(h, '2026-10', '2026-12')]).toEqual([
      ['2026-10', 15],
      ['2026-11', 0],
      ['2026-12', 3],
    ]);
  });
});

describe('proyección de meses pasados', () => {
  it('usa solo lo anterior al mes', () => {
    // 10 al día hasta octubre y 30 al día en noviembre: la previsión de noviembre no lo sabe
    const h = historyFrom([...daily('2026-05-01', '2026-10-31', () => 10), ...daily('2026-11-01', '2026-11-30', () => 30)]);
    expect(forecastMonth(h, 'month', '2026-11')).toBeCloseTo(300, 0);
    expect(forecastMonth(h, 'week', '2026-11')).toBeCloseTo(300, 0);
    expect(forecastMonth(h, 'month', '2026-12')).toBeGreaterThan(310);
    expect(forecastMonth(h, 'month', '2026-05')).toBeNull();
  });
});
