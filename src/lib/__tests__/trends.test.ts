import { afterEach, describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { applyLanguage } from '../i18n';
import {
  cadenceOf,
  categoryChanges,
  describeTrends,
  detectRecurring,
  monthlyAverage,
  summarizeTrends,
  weekdayPeak,
  weeklyHabits,
} from '../trends';
import type { Expense } from '../types';
import { cat, exp, mer } from './helpers';

const TODAY = '2026-12-14';
const at = (day: string, hour = 12) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hour).toISOString();
};
const lookups = (extra: Partial<{ cats: ReturnType<typeof cat>[]; mers: ReturnType<typeof mer>[] }> = {}) => ({
  categories: new Map((extra.cats ?? [cat('gas', 'Gasolina', { icon: '⛽' }), cat('mkt', 'Mercado', { icon: '🛒' }), cat('rest', 'Restaurantes'), cat('ent', 'Entretenimiento'), cat('sal', 'Salario', { kind: 'income' })]).map((c) => [c.id, c])),
  merchants: new Map((extra.mers ?? [mer('shell', 'Shell', 'shell')]).map((m) => [m.id, m])),
  events: new Map(),
});
let n = 0;
const spend = (day: string, amount: number, extra: Partial<Expense> = {}) =>
  exp(`e${n++}`, { spent_at: at(day), amount, amount_base: amount, ...extra });

afterEach(() => applyLanguage('es'));

/** Gasolina cada dos semanas (con importe variable) desde agosto. */
function gas(): Expense[] {
  const amounts = [48, 52, 50, 55, 47, 51, 49, 53, 50];
  return amounts.map((a, i) => spend(addDays('2026-08-10', i * 14), a, { merchant_id: 'shell', category_id: 'gas' }));
}

/** Netflix el día 5 de cada mes, sin comercio: se reconoce por el nombre. */
function netflix(): Expense[] {
  return ['07', '08', '09', '10', '11', '12'].map((m) => spend(`2026-${m}-05`, 15.99, { name: 'Netflix', category_id: 'ent' }));
}

describe('ritmos', () => {
  it('nombre del ritmo según el intervalo', () => {
    expect(cadenceOf(7)).toBe('weekly');
    expect(cadenceOf(14)).toBe('biweekly');
    expect(cadenceOf(31)).toBe('monthly');
    expect(cadenceOf(90)).toBe('quarterly');
    expect(cadenceOf(365)).toBe('yearly');
    expect(cadenceOf(10)).toBe('days');
  });
});

describe('gastos recurrentes', () => {
  it('detecta la gasolina cada dos semanas y la suscripción mensual', () => {
    const found = detectRecurring([...gas(), ...netflix()], lookups(), { today: TODAY });
    const shell = found.find((p) => p.key === 'shell')!;
    expect(shell).toMatchObject({ kind: 'merchant', cadence: 'biweekly', amount: 50, occurrences: 9, fixedAmount: false });
    // última el 2026-11-30: la próxima, dos semanas después
    expect(shell.next).toBe('2026-12-14');
    const nf = found.find((p) => p.kind === 'name')!;
    expect(nf).toMatchObject({ key: 'netflix', label: 'Netflix', cadence: 'monthly', amount: 15.99, fixedAmount: true });
    expect(nf.next).toBe('2027-01-04');
    // la categoría Gasolina es siempre Shell: no se repite
    expect(found.some((p) => p.kind === 'category' && p.key === 'gas')).toBe(false);
    // lo que más pesa al año va primero
    expect(found[0].key).toBe('shell');
  });

  it('ignora lo irregular, lo que ya no se repite y los ingresos', () => {
    const irregular = ['2026-09-01', '2026-09-04', '2026-10-20', '2026-10-22', '2026-12-01'].map((d) => spend(d, 30, { name: 'Ferretería' }));
    const stale = ['01', '02', '03', '04'].map((m) => spend(`2026-${m}-10`, 40, { name: 'Gimnasio' }));
    const salary = ['09', '10', '11', '12'].map((m) => spend(`2026-${m}-01`, 3000, { name: 'Nómina', category_id: 'sal' }));
    const deleted = netflix().map((e) => ({ ...e, deleted_at: '2026-12-01T00:00:00.000Z' }));
    expect(detectRecurring([...irregular, ...stale, ...salary, ...deleted], lookups(), { today: TODAY })).toEqual([]);
  });

  it('cenar fuera cada semana en sitios distintos cuenta como categoría', () => {
    const places = ['Sushi Bar', 'Pizzeria', 'Le Petit'];
    const list = Array.from({ length: 18 }, (_, w) => spend(addDays('2026-08-15', w * 7), 70 + (w % 4) * 10, { category_id: 'rest', name: places[w % 3] }));
    const found = detectRecurring(list, lookups(), { today: TODAY });
    expect(found.map((p) => [p.kind, p.key, p.cadence])).toEqual([['category', 'rest', 'weekly']]);
  });

  it('usa el importe del ámbito (tu parte)', () => {
    const found = detectRecurring(gas(), lookups(), { today: TODAY, amountOf: (e) => e.amount / 2 });
    expect(found[0].amount).toBe(25);
  });
});

describe('hábitos semanales', () => {
  it('resume el mercado como un gasto por semana', () => {
    const list: Expense[] = [];
    for (let w = 0; w < 8; w++) {
      const monday = addDays('2026-10-19', w * 7);
      list.push(spend(monday, 40, { category_id: 'mkt', name: 'Súper A' }));
      list.push(spend(addDays(monday, 3), 30, { category_id: 'mkt', name: w % 2 ? 'Súper B' : 'Frutería' }));
    }
    const habits = weeklyHabits(list, lookups(), { today: TODAY });
    expect(habits.find((h) => h.kind === 'category')).toMatchObject({ key: 'mkt', perWeek: 70, timesPerWeek: 2 });
    // Súper A también aparece cada semana (una vez): es un ritmo semanal, no un hábito
    const rec = detectRecurring(list, lookups(), { today: TODAY });
    expect(rec.find((p) => p.key === 'super a')).toMatchObject({ cadence: 'weekly', amount: 40 });
  });
});

describe('cambios por categoría y promedios', () => {
  // restaurantes: 100 al mes de junio a agosto, 200 de septiembre a noviembre; mercado estable
  const list = (): Expense[] =>
    ['06', '07', '08', '09', '10', '11'].flatMap((m, i) => [
      spend(`2026-${m}-15`, i < 3 ? 100 : 200, { category_id: 'rest' }),
      spend(`2026-${m}-16`, 300, { category_id: 'mkt' }),
    ]);

  it('detecta la subida y no lo que no cambia', () => {
    const changes = categoryChanges(list(), lookups(), { today: TODAY });
    expect(changes).toEqual([{ key: 'rest', label: 'Restaurantes', icon: null, recent: 200, before: 100, change: 1, months: 3 }]);
  });

  it('sin historial suficiente no compara', () => {
    expect(categoryChanges(list().filter((e) => e.spent_at > at('2026-09-01')), lookups(), { today: TODAY })).toEqual([]);
  });

  it('promedio mensual de los meses completos', () => {
    expect(monthlyAverage(list(), lookups(), { today: TODAY })).toEqual({ average: 500, months: 3 });
    expect(monthlyAverage([], lookups(), { today: TODAY })).toBeNull();
  });
});

describe('día de la semana', () => {
  it('destaca el sábado si se gasta mucho más', () => {
    const list: Expense[] = [];
    for (let w = 0; w < 12; w++) {
      const monday = addDays('2026-09-21', w * 7);
      for (let d = 0; d < 5; d++) list.push(spend(addDays(monday, d), 10));
      list.push(spend(addDays(monday, 5), 80)); // sábado
    }
    const peak = weekdayPeak(list, lookups(), { today: TODAY })!;
    expect(peak.weekday).toBe(6);
    expect(peak.average).toBe(80);
    // con todo repartido por igual no hay pico
    expect(weekdayPeak(list.map((e) => ({ ...e, amount_base: 10 })), lookups(), { today: TODAY })).toBeNull();
  });
});

describe('frases', () => {
  it('en español, inglés y francés', () => {
    const s = summarizeTrends([...gas(), ...netflix()], lookups(), { today: TODAY });
    const es = describeTrends(s, 'CAD').map((l) => l.text);
    expect(es).toContain('Sueles gastar unos 50 $ en Shell cada dos semanas');
    expect(es).toContain('Pagas 15,99 $ en Netflix cada mes');
    const shell = describeTrends(s, 'CAD').find((l) => l.id === 'r:merchant:shell')!;
    expect(shell.open).toEqual({ dim: 'merchant', key: 'shell', label: 'Shell' });
    applyLanguage('en');
    expect(describeTrends(s, 'CAD').map((l) => l.text)).toContain('You usually spend about $50 on Shell every two weeks');
    applyLanguage('fr');
    expect(describeTrends(s, 'CAD').map((l) => l.text)).toContain('Vous payez 15,99 $ chez Netflix chaque mois');
  });
});
