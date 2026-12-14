import { describe, expect, it } from 'vitest';
import type { Lookups, Scope } from '../balances';
import { buildMonthlyReport, dueReportMonth, laterMonth, monthBounds, monthHasExpenses, shiftMonth } from '../monthlyReport';
import { LocalStore } from '../store';
import { cat, exp, MemoryKV } from './helpers';

const lookups = (): Lookups => ({
  categories: new Map([
    ['food', cat('food', 'Restaurantes')],
    ['fly', cat('fly', 'Vuelos')],
    ['pay', cat('pay', 'Salario', { kind: 'income' })],
  ]),
  merchants: new Map(),
  events: new Map(),
});
const me: Scope = { kind: 'me', userId: 'u1' };
const at = (day: string) => `${day}T15:00:00.000Z`;

describe('informe mensual', () => {
  it('límites de mes y cambio de mes', () => {
    expect(monthBounds('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthBounds('2028-02').to).toBe('2028-02-29');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('total, categorías, comparación, promedio y gasto más grande', () => {
    const expenses = [
      exp('a', { category_id: 'food', amount: 30, amount_base: 30, spent_at: at('2026-11-03') }),
      exp('b', { category_id: 'fly', amount: 300, amount_base: 300, spent_at: at('2026-11-20') }),
      exp('c', { category_id: 'food', amount: 60, amount_base: 60, spent_at: at('2026-11-25') }),
      exp('d', { category_id: 'pay', amount: 2000, amount_base: 2000, spent_at: at('2026-11-01') }),
      exp('e', { category_id: 'food', amount: 300, amount_base: 300, spent_at: at('2026-10-10') }),
      exp('x', { category_id: 'food', amount: 999, amount_base: 999, spent_at: at('2026-11-05'), deleted_at: '2026-11-06T00:00:00Z' }),
    ];
    const r = buildMonthlyReport(expenses, lookups(), '2026-11', me, 'CAD', '2026-12-14');
    expect(r.total).toBe(390);
    expect(r.count).toBe(3);
    expect(r.income).toBe(2000);
    expect(r.days).toBe(30);
    expect(r.dailyAvg).toBe(13);
    expect(r.prevTotal).toBe(300);
    expect(r.change).toBeCloseTo(0.3);
    expect(r.categories.map((c) => [c.key, c.total])).toEqual([
      ['fly', 300],
      ['food', 90],
    ]);
    expect(r.biggest?.expense.id).toBe('b');
  });

  it('mes en curso: el promedio cuenta los días transcurridos', () => {
    const r = buildMonthlyReport([exp('a', { amount_base: 70, spent_at: at('2026-12-02') })], lookups(), '2026-12', me, 'CAD', '2026-12-07');
    expect(r.days).toBe(7);
    expect(r.dailyAvg).toBe(10);
    expect(r.prevTotal).toBeNull();
    expect(r.change).toBeNull();
  });

  it('en un grupo solo cuenta tu parte', () => {
    const shared = exp('g', {
      group_id: 'g1',
      amount: 100,
      amount_base: 100,
      spent_at: at('2026-11-10'),
      split: { mode: 'equal', shares: [{ user_id: 'u1', value: 1 }, { user_id: 'u2', value: 1 }] },
    });
    expect(buildMonthlyReport([shared], lookups(), '2026-11', me, 'CAD', '2026-12-01').total).toBe(50);
  });

  it('se ofrece una vez, el mes siguiente y solo si hubo gastos', () => {
    const has = (m: string) => m === '2026-11';
    expect(dueReportMonth('2026-12-01', undefined, has)).toBe('2026-11');
    expect(dueReportMonth('2026-12-14', '2026-10', has)).toBe('2026-11');
    expect(dueReportMonth('2026-12-14', '2026-11', has)).toBeNull();
    expect(dueReportMonth('2027-01-02', '2026-11', has)).toBeNull();
    expect(monthHasExpenses([exp('a', { spent_at: at('2026-11-03') })], '2026-11')).toBe(true);
    expect(monthHasExpenses([exp('a', { spent_at: at('2026-11-03'), deleted_at: 'x' })], '2026-11')).toBe(false);
  });

  it('el último informe mostrado se une entre dispositivos', async () => {
    expect(laterMonth('2026-10', '2026-11')).toBe('2026-11');
    expect(laterMonth(undefined, '2026-11')).toBe('2026-11');
    expect(laterMonth('2026-11', null)).toBe('2026-11');

    const { syncPrefs } = await import('../prefs');
    const { randomBytes } = await import('@noble/hashes/utils.js');
    const key = randomBytes(32);
    const row: Record<string, unknown> = { prefs: null, prefs_updated_at: null };
    const sb = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...row }, error: null }) }) }),
        update: (patch: Record<string, unknown>) => ({
          eq: async () => {
            Object.assign(row, patch);
            return { error: null };
          },
        }),
      }),
    } as never;
    const phone = new LocalStore(new MemoryKV());
    await phone.load();
    phone.setSettings({ userId: 'u1', monthlyReportShown: '2026-11' });
    await syncPrefs(sb, phone, 'u1', key);
    const web = new LocalStore(new MemoryKV());
    await web.load();
    web.setSettings({ userId: 'u1', monthlyReportShown: '2026-10' });
    await syncPrefs(sb, web, 'u1', key);
    expect(web.settings.monthlyReportShown).toBe('2026-11');
  });
});
