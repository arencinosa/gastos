import { describe, expect, it } from 'vitest';
import { computeBalance } from '../balances';
import { buildMonthlyReport } from '../monthlyReport';
import { netRefunds, obviousOriginal, refundCandidates } from '../refunds';
import { expandSpread } from '../spread';
import { cat, exp } from './helpers';

const lookups = {
  categories: new Map([
    ['vue', cat('vue', 'Vuelos')],
    ['res', cat('res', 'Restaurantes')],
  ]),
  merchants: new Map(),
  events: new Map(),
};

const flight = exp('vuelo', { name: 'Ryanair', amount: 200, amount_base: 200, category_id: 'vue', spent_at: '2026-11-10T15:00:00.000Z' });
const dinner = exp('cena', { name: 'Cena', amount: 50, amount_base: 50, category_id: 'res', spent_at: '2026-12-05T15:00:00.000Z' });
const refund = (amount: number, extra = {}) =>
  exp('reemb', { name: 'Ryanair', amount, amount_base: amount, category_id: 'vue', spent_at: '2026-12-09T15:00:00.000Z', refund_of: 'vuelo', ...extra });

describe('reembolsos vinculados', () => {
  it('no cuentan en su mes: se descuentan del original, en el suyo', () => {
    const all = [flight, dinner, refund(-164.84)];
    const dec = computeBalance(all, 'category', lookups, { from: '2026-12-01', to: '2026-12-31' });
    expect(dec.total).toBe(50);
    expect(dec.rows.map((r) => r.key)).toEqual(['res']);
    const nov = computeBalance(all, 'category', lookups, { from: '2026-11-01', to: '2026-11-30' });
    expect(nov.total).toBe(35.16);
    expect(nov.count).toBe(1);
  });

  it('devuelto entero: el original deja de contar', () => {
    const nov = computeBalance([flight, refund(-200)], 'month', lookups, {});
    expect(nov.total).toBe(0);
    // ni por debajo de cero si el tipo de cambio hace que se devuelva algo más
    expect(netRefunds([flight, refund(-203)])[0].amount_base).toBe(0);
  });

  it('sin vincular, o con el original borrado, cuenta en su fecha como siempre', () => {
    const loose = refund(-100, { refund_of: null });
    expect(computeBalance([flight, loose], 'month', lookups, {}).rows.map((r) => [r.key, r.total])).toEqual([
      ['2026-12', -100],
      ['2026-11', 200],
    ]);
    const gone = { ...flight, deleted_at: '2026-12-10T00:00:00.000Z' };
    expect(netRefunds([gone, refund(-100)]).map((e) => e.id)).toEqual(['vuelo', 'reemb']);
  });

  it('en otra moneda: se compara en la moneda principal; si falta el cambio, cuenta en su fecha', () => {
    const usd = { ...flight, currency: 'USD', amount: 150, fx_rate: 1.4, amount_base: 210, amount_event: 150 };
    const r = refund(-75, { currency: 'USD', fx_rate: 1.36, amount_base: -102 });
    const [o] = netRefunds([usd, r]);
    expect([o.amount, o.amount_base, o.amount_event]).toEqual([77.14, 108, 77.14]);
    const pending = refund(-75, { currency: 'EUR', fx_rate: null, amount_base: null });
    expect(netRefunds([usd, pending])).toHaveLength(2);
  });

  it('varios reembolsos de un gasto se suman; el reparto exacto se reduce igual', () => {
    const shared = { ...flight, split: { mode: 'exact' as const, shares: [{ user_id: 'u1', value: 120 }, { user_id: 'u2', value: 80 }] } };
    const out = netRefunds([shared, refund(-50), { ...refund(-50), id: 'reemb2' }]);
    expect(out).toHaveLength(1);
    expect(out[0].amount).toBe(100);
    expect(out[0].split?.shares.map((s) => s.value)).toEqual([60, 40]);
  });

  it('aplicarlo dos veces no cambia nada, y un gasto repartido en días reparte lo que queda', () => {
    const stay = { ...flight, spread_days: 2 };
    const once = netRefunds([stay, refund(-100)]);
    expect(netRefunds(once)).toBe(once);
    expect(expandSpread([stay, refund(-100)]).map((p) => p.amount)).toEqual([50, 50]);
  });

  it('el informe mensual tampoco lo cuenta en el mes del reembolso', () => {
    const r = buildMonthlyReport([flight, dinner, refund(-164.84)], lookups, '2026-12', { kind: 'me', userId: 'u1' }, 'CAD', '2026-12-19');
    expect(r.total).toBe(50);
  });
});

describe('qué gasto devuelve un reembolso', () => {
  const merchantOf = () => null;
  const older = exp('viejo', { name: 'Ryanair', amount: 164.84, amount_base: 164.84, spent_at: '2026-10-01T15:00:00.000Z' });
  const draft = { amount: -164.84, currency: 'CAD', spent_at: '2026-12-09T15:00:00.000Z', name: 'RYANAIR REFUND' };

  it('propone primero el mismo comercio e importe, y nunca gastos posteriores ni otros reembolsos', () => {
    const later = exp('luego', { name: 'Ryanair', amount: 164.84, spent_at: '2026-12-15T15:00:00.000Z' });
    const ids = refundCandidates(draft, [dinner, flight, older, later, refund(-10)], merchantOf).map((e) => e.id);
    expect(ids).toEqual(['viejo', 'vuelo', 'cena']);
  });

  it('el evidente: mismo comercio e importe exacto, aún sin reembolsar', () => {
    expect(obviousOriginal(draft, [flight, older], merchantOf)?.id).toBe('viejo');
    expect(obviousOriginal(draft, [flight], merchantOf)).toBeNull();
    const done = refund(-164.84, { id: 'otro', refund_of: 'viejo' });
    expect(obviousOriginal(draft, [older, done], merchantOf)).toBeNull();
  });
});
