import { describe, expect, it } from 'vitest';
import { alertLevels, budgetAlerts, budgetStatus, categoryAlerts, categoryBudgets, dailyLimits, levelFor, newAlerts, pacePerDay, pruneSent, sentKeys } from '../budget';
import type { TripEvent } from '../types';
import { cat, ev, exp } from './helpers';

const trip = (budget: TripEvent['budget']): TripEvent => ({ ...ev('e1', 'Roma', '2026-03-10', '2026-03-13'), budget });
const at = (day: string) => `${day}T12:00:00`;
const value = (e: { amount_base: number | null }) => e.amount_base;
const fmt = (n: number) => n.toFixed(2);

describe('dailyLimits', () => {
  const days = ['2026-03-10', '2026-03-11', '2026-03-12'];

  it('reparte por igual en céntimos exactos', () => {
    const { limits, overAllocated } = dailyLimits(100, days);
    expect([...limits.values()].map((l) => l.limit)).toEqual([33.34, 33.33, 33.33]);
    expect(overAllocated).toBe(false);
  });

  it('respeta los días ajustados y recalcula los demás', () => {
    const { limits } = dailyLimits(300, days, { '2026-03-11': 200 });
    expect(limits.get('2026-03-11')).toEqual({ limit: 200, manual: true });
    expect(limits.get('2026-03-10')).toEqual({ limit: 50, manual: false });
    expect(limits.get('2026-03-12')).toEqual({ limit: 50, manual: false });
  });

  it('ignora ajustes fuera de las fechas y marca si se pasan del total', () => {
    const { limits, overAllocated } = dailyLimits(100, days, { '2026-03-10': 150, '2026-04-01': 999 });
    expect(limits.get('2026-03-11')!.limit).toBe(0);
    expect(limits.has('2026-04-01')).toBe(false);
    expect(overAllocated).toBe(true);
  });
});

describe('budgetStatus', () => {
  it('sin límite devuelve null', () => {
    expect(budgetStatus(trip(null), [], value)).toBeNull();
    expect(budgetStatus(trip({ total: 0 }), [], value)).toBeNull();
  });

  it('descuenta reservas y excluidos antes de repartir entre los días', () => {
    const expenses = [
      exp('vuelo', { event_id: 'e1', amount_base: 200, spent_at: at('2026-02-01') }),
      exp('tren', { event_id: 'e1', amount_base: 100, spent_at: at('2026-03-10'), exclude_from_average: true }),
      exp('cena', { event_id: 'e1', amount_base: 90, spent_at: at('2026-03-10') }),
      // alojamiento repartido en 4 noches: 40 por día
      exp('hotel', { event_id: 'e1', amount_base: 160, spent_at: at('2026-03-10'), spread_days: 4 }),
      exp('otro', { event_id: 'e2', amount_base: 999, spent_at: at('2026-03-10') }),
      exp('sincambio', { event_id: 'e1', amount_base: null, spent_at: at('2026-03-11') }),
    ];
    const s = budgetStatus(trip({ total: 1100 }), expenses, value)!;
    expect(s.spent).toBe(550);
    expect(s.remaining).toBe(550);
    expect(s.reserved).toBe(300);
    expect(s.pool).toBe(800);
    expect(s.unconverted).toBe(1);
    expect(s.days.map((d) => [d.limit, d.spent])).toEqual([
      [200, 130],
      [200, 40],
      [200, 40],
      [200, 40],
    ]);
  });

  it('no cuenta ingresos ni transferencias', () => {
    const expenses = [
      exp('sueldo', { event_id: 'e1', amount_base: 500, spent_at: at('2026-03-10'), category_id: 'ing' }),
      exp('pago', { event_id: 'e1', amount_base: 50, spent_at: at('2026-03-10'), transfer_to: 'u2' }),
    ];
    const s = budgetStatus(trip({ total: 400 }), expenses, value, (e) => e.category_id === 'ing')!;
    expect(s.spent).toBe(0);
  });

  it('calcula el ritmo para el resto del viaje', () => {
    const expenses = [exp('a', { event_id: 'e1', amount_base: 160, spent_at: at('2026-03-10') })];
    const s = budgetStatus(trip({ total: 400 }), expenses, value)!;
    // quedan 240 para 3 días
    expect(pacePerDay(s, '2026-03-11')).toBe(80);
    expect(pacePerDay(s, '2026-03-10')).toBeNull();
    expect(pacePerDay(s, '2026-03-20')).toBeNull();
  });
});

describe('avisos', () => {
  it('niveles al 80 % y al 100 %', () => {
    expect(levelFor(79, 100)).toBeNull();
    expect(levelFor(80, 100)).toBe(80);
    expect(levelFor(100, 100)).toBe(100);
    expect(levelFor(130, 100)).toBe(100);
    expect(levelFor(5, 0)).toBe(100);
    expect(levelFor(0, 0)).toBeNull();
  });

  it('avisa del total y del día, una sola vez por nivel', () => {
    const t = trip({ total: 400 });
    const expenses = [exp('a', { event_id: 'e1', amount_base: 95, spent_at: at('2026-03-11') })];
    const statusOf = (x: TripEvent) => budgetStatus(x, expenses, value);
    const first = newAlerts([t], statusOf, {}, '2026-03-11', () => fmt);
    expect(first.map((a) => [a.scope, a.level])).toEqual([['day', 80]]);
    const sent = Object.fromEntries(first.flatMap((a) => sentKeys(a)).map((k) => [k, '2026-03-11']));
    expect(newAlerts([t], statusOf, sent, '2026-03-11', () => fmt)).toEqual([]);
    // al pasar el 100 % llega un aviso nuevo, y ya no el del 80 %
    expenses.push(exp('b', { event_id: 'e1', amount_base: 10, spent_at: at('2026-03-11') }));
    const second = newAlerts([t], statusOf, sent, '2026-03-11', () => fmt);
    expect(second.map((a) => [a.scope, a.level])).toEqual([['day', 100]]);
    expect(sentKeys(second[0])).toEqual([second[0].key.replace(/100$/, '80'), second[0].key]);
  });

  it('umbrales elegidos: uno solo, varios o por encima del 100 %', () => {
    expect(alertLevels(undefined)).toEqual([80, 100]);
    expect(alertLevels([])).toEqual([80, 100]);
    expect(alertLevels([100, 50, 50, 0, 9999, 74.6, 'x'])).toEqual([50, 75, 100]);
    expect(levelFor(60, 100, [50, 75, 100, 120])).toBe(50);
    expect(levelFor(125, 100, [50, 75, 100, 120])).toBe(120);
    expect(levelFor(99, 100, [100])).toBeNull();
    expect(levelFor(5, 0, [50, 90])).toBe(90);

    const levels = [50, 90, 120];
    const t = trip({ total: 4000 });
    const expenses = [exp('a', { event_id: 'e1', amount_base: 2100, spent_at: at('2026-02-01') })];
    const statusOf = (x: TripEvent) => budgetStatus(x, expenses, value);
    const first = newAlerts([t], statusOf, {}, '2026-03-11', () => fmt, levels);
    expect(first.map((a) => [a.scope, a.level])).toEqual([['total', 50]]);
    const sent = Object.fromEntries(first.flatMap((a) => sentKeys(a, levels)).map((k) => [k, '2026-03-11']));
    expect(newAlerts([t], statusOf, sent, '2026-03-11', () => fmt, levels)).toEqual([]);
    // al pasar el 120 % se avisa una vez, sin repetir el 90 % que se saltó
    expenses.push(exp('b', { event_id: 'e1', amount_base: 3000, spent_at: at('2026-02-01') }));
    const second = newAlerts([t], statusOf, sent, '2026-03-11', () => fmt, levels);
    expect(second.map((a) => a.level)).toEqual([120]);
    expect(second[0].title).toContain('127 %');
    for (const k of sentKeys(second[0], levels)) sent[k] = '2026-03-11';
    expect(newAlerts([t], statusOf, sent, '2026-03-11', () => fmt, levels)).toEqual([]);
  });

  it('cambiar el límite permite volver a avisar', () => {
    const expenses = [exp('a', { event_id: 'e1', amount_base: 350, spent_at: at('2026-02-01') })];
    const a1 = budgetAlerts(trip({ total: 400 }), budgetStatus(trip({ total: 400 }), expenses, value)!, '2026-03-01', fmt);
    const a2 = budgetAlerts(trip({ total: 420 }), budgetStatus(trip({ total: 420 }), expenses, value)!, '2026-03-01', fmt);
    expect(a1[0].level).toBe(80);
    expect(a2[0].key).not.toBe(a1[0].key);
  });

  it('no mira eventos terminados y olvida avisos antiguos', () => {
    const expenses = [exp('a', { event_id: 'e1', amount_base: 999, spent_at: at('2026-03-11') })];
    expect(newAlerts([trip({ total: 10 })], (x) => budgetStatus(x, expenses, value), {}, '2026-03-20', () => fmt)).toEqual([]);
    expect(pruneSent({ a: '2026-01-01', b: '2026-03-01' }, '2026-03-20')).toEqual({ b: '2026-03-01' });
  });
});

describe('presupuesto mensual por categoría', () => {
  const food = cat('c1', 'Mercado', { budget: 300, icon: '🛒' });
  const fun = cat('c2', 'Ocio', { budget: 100, sort_order: 1 });
  const salary = cat('c3', 'Salario', { kind: 'income', budget: 50 });
  const none = cat('c4', 'Otros');
  const cats = [fun, food, salary, none];
  const name = (c: { name: string }) => c.name;

  it('suma lo del mes por categoría, con la parte del mes de los repartidos', () => {
    const list = categoryBudgets(
      cats,
      [
        exp('a', { category_id: 'c1', amount_base: 120, spent_at: at('2026-03-05') }),
        exp('b', { category_id: 'c1', amount_base: 999, spent_at: at('2026-02-28') }),
        exp('c', { category_id: 'c1', amount_base: 50, spent_at: at('2026-03-09'), deleted_at: '2026-03-10T00:00:00Z' }),
        // 4 noches desde el 30 de marzo: 2 en marzo
        exp('d', { category_id: 'c2', amount_base: 80, spent_at: at('2026-03-30'), spread_days: 4 }),
        exp('e', { category_id: 'c2', amount_base: null, spent_at: at('2026-03-02') }),
        exp('f', { category_id: 'c3', amount_base: 5000, spent_at: at('2026-03-01') }),
        exp('g', { category_id: 'c4', amount_base: 30, spent_at: at('2026-03-01') }),
      ],
      '2026-03',
      value,
    );
    expect(list.map((s) => [s.category?.id, s.limit, s.spent, s.remaining, s.unconverted])).toEqual([
      ['c1', 300, 120, 180, 0],
      ['c2', 100, 40, 60, 1],
    ]);
  });

  it('ignora las archivadas y las de ingreso', () => {
    expect(categoryBudgets([cat('x', 'X', { budget: 10, archived: true }), salary], [], '2026-03', value)).toEqual([]);
  });

  it('avisa del umbral más alto alcanzado una sola vez por mes y presupuesto', () => {
    const list = categoryBudgets(
      [food, fun],
      [
        exp('a', { category_id: 'c1', amount_base: 250, spent_at: at('2026-03-05') }),
        exp('b', { category_id: 'c2', amount_base: 130, spent_at: at('2026-03-05') }),
      ],
      '2026-03',
      value,
    );
    const alerts = categoryAlerts(list, {}, fmt, name);
    expect(alerts.map((a) => [a.key, a.level, a.scope, a.categoryId, a.period])).toEqual([
      ['cat:c1:2026-03:300:80', 80, 'category', 'c1', '2026-03'],
      ['cat:c2:2026-03:100:100', 100, 'category', 'c2', '2026-03'],
    ]);
    expect(alerts[0].title).toBe('🛒 Mercado: 83 % del presupuesto del mes');
    expect(alerts[1].body).toBe('Este mes llevas 130.00 de 100.00 (30.00 por encima).');
    const sent = Object.fromEntries(alerts.flatMap((a) => sentKeys(a)).map((k) => [k, '2026-03-05']));
    expect(categoryAlerts(list, sent, fmt, name)).toEqual([]);
    // umbrales propios
    expect(categoryAlerts(list, {}, fmt, name, [50, 120]).map((a) => a.level)).toEqual([50, 120]);
  });
});

describe('presupuesto anual y total', () => {
  const food = cat('c1', 'Mercado', { budget: 300, budget_year: 1000, icon: '🛒' });
  const fun = cat('c2', 'Ocio', { budget_year: 200, sort_order: 1 });
  const salary = cat('c3', 'Salario', { kind: 'income', budget_year: 50 });
  const cats = [fun, food, salary];
  const name = (c: { name: string }) => c.name;
  const expenses = [
    exp('a', { category_id: 'c1', amount_base: 120, spent_at: at('2026-03-05') }),
    exp('b', { category_id: 'c1', amount_base: 700, spent_at: at('2026-11-20') }),
    exp('c', { category_id: 'c1', amount_base: 999, spent_at: at('2025-12-31') }),
    // 4 noches desde el 30 de diciembre: 2 en 2026
    exp('d', { category_id: 'c2', amount_base: 80, spent_at: at('2026-12-30'), spread_days: 4 }),
    exp('e', { category_id: null, amount_base: 30, spent_at: at('2026-06-01') }),
    exp('f', { category_id: 'c3', amount_base: 5000, spent_at: at('2026-03-01') }),
  ];

  it('suma lo del año por categoría, con la parte del año de los repartidos', () => {
    const list = categoryBudgets(cats, expenses, '2026', value);
    expect(list.map((s) => [s.category?.id, s.period, s.limit, s.spent])).toEqual([
      ['c1', '2026', 1000, 820],
      ['c2', '2026', 200, 40],
    ]);
  });

  it('el total cuenta todos los gastos del periodo menos los ingresos, delante', () => {
    const year = categoryBudgets(cats, expenses, '2026', value, { month: 100, year: 1000 });
    expect(year.map((s) => [s.category?.id ?? 'total', s.limit, s.spent])[0]).toEqual(['total', 1000, 890]);
    const month = categoryBudgets(cats, expenses, '2026-03', value, { month: 100, year: 1000 });
    expect(month.map((s) => [s.category?.id ?? 'total', s.limit, s.spent])).toEqual([
      ['total', 100, 120],
      ['c1', 300, 120],
    ]);
    // sin presupuestos de categoría, solo el total
    expect(categoryBudgets([salary], expenses, '2026', value, { year: 500 }).map((s) => s.spent)).toEqual([890]);
  });

  it('avisa con textos del año y claves que no chocan con las del mes', () => {
    const list = categoryBudgets(cats, expenses, '2026', value, { year: 1000 });
    const alerts = categoryAlerts(list, {}, fmt, name);
    expect(alerts.map((a) => [a.key, a.level, a.categoryId, a.period])).toEqual([
      ['year:total:2026:1000:80', 80, undefined, '2026'],
      ['year:c1:2026:1000:80', 80, 'c1', '2026'],
    ]);
    expect(alerts[1].title).toBe('🛒 Mercado: 82 % del presupuesto del año');
    expect(alerts[1].body).toBe('Este año llevas 820.00 de 1000.00. Quedan 180.00.');
    const over = categoryAlerts(categoryBudgets([salary], expenses, '2026', value, { year: 800 }), {}, fmt, name);
    expect(over.map((a) => [a.key, a.categoryId, a.title])).toEqual([['year:total:2026:800:100', undefined, 'Todos los gastos: presupuesto del año alcanzado']]);
  });

  it('los avisos anuales se recuerdan todo el año', () => {
    const sent = { 'year:c1:2026:1000:80': '2026-02-01', 'cat:c1:2026-02:300:80': '2026-02-01', 'year:c1:2025:1000:80': '2025-02-01' };
    expect(pruneSent(sent, '2026-11-20')).toEqual({ 'year:c1:2026:1000:80': '2026-02-01' });
  });
});
