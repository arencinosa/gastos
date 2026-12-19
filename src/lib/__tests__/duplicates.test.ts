import { describe, expect, it } from 'vitest';
import { applyImport, buildProposals } from '../bankImport';
import { duplicateReason, routeOf } from '../duplicates';
import { findDuplicates } from '../receipts';
import { LocalStore } from '../store';
import type { BankAccount } from '../types';
import { cat, exp, MemoryKV } from './helpers';

describe('trayectos', () => {
  it('códigos de aeropuerto y nombres con flecha', () => {
    expect(routeOf('AIR CANADA YUL-CDG 0142')).toBe('yul>cdg');
    expect(routeOf('Vuelo YUL → CDG')).toBe('yul>cdg');
    expect(routeOf('Vuelo Montreal → París')).toBe('montreal>paris');
    expect(routeOf('Billet de train Montréal -> Québec')).toBe('montreal>quebec');
    // un par de monedas o un texto cualquiera no es un trayecto
    expect(routeOf('Cambio USD/CAD')).toBeNull();
    expect(routeOf('Tim Hortons')).toBeNull();
    expect(routeOf(null)).toBeNull();
  });
});

describe('cuándo dos gastos parecen el mismo', () => {
  const base = { amount: 18.4, currency: 'CAD', spent_at: '2026-03-10T15:00:00.000Z', merchant: 'Uber' };

  it('mismo importe y comercio en fechas cercanas', () => {
    expect(duplicateReason(base, { ...base, spent_at: '2026-03-11T20:00:00.000Z' })).toBe('same');
    // a la misma hora es casi seguro el mismo recibo
    expect(duplicateReason(base, { ...base, spent_at: '2026-03-10T15:01:00.000Z' })).toBe('exact');
    expect(duplicateReason(base, { ...base, merchant: null })).toBe('same');
    expect(duplicateReason(base, { ...base, merchant: 'Lyft' })).toBeNull();
    expect(duplicateReason(base, { ...base, currency: 'USD' })).toBeNull();
    expect(duplicateReason(base, { ...base, amount: -18.4 })).toBeNull();
  });

  it('el mismo comercio a la misma hora, con importe parecido (dos recibos de Uber)', () => {
    expect(duplicateReason(base, { ...base, amount: 21.9, spent_at: '2026-03-10T15:25:00.000Z' })).toBe('time');
    // dos horas después es otro viaje
    expect(duplicateReason(base, { ...base, amount: 21.9, spent_at: '2026-03-10T17:00:00.000Z' })).toBeNull();
    // el doble de caro tampoco
    expect(duplicateReason(base, { ...base, amount: 40, spent_at: '2026-03-10T15:10:00.000Z' })).toBeNull();
    // sin hora (banco) no se compara por la hora
    expect(duplicateReason(base, { ...base, amount: 21.9, timeKnown: false })).toBeNull();
  });

  it('el mismo trayecto el mismo día, aunque sea en otra moneda', () => {
    const flight = { amount: 640, currency: 'EUR', spent_at: '2026-03-10T15:00:00.000Z', text: 'Vuelo YUL → CDG' };
    const bank = { amount: 935.2, currency: 'CAD', spent_at: '2026-03-10T17:00:00.000Z', timeKnown: false, text: 'AIR CANADA YUL-CDG' };
    expect(duplicateReason(flight, bank)).toBe('route');
    expect(duplicateReason(flight, { ...bank, spent_at: '2026-03-14T17:00:00.000Z' })).toBeNull();
    expect(duplicateReason(flight, { ...bank, text: 'AIR CANADA CDG-YUL' })).toBeNull();
    // en la misma moneda, un importe muy distinto es otro billete
    expect(duplicateReason(flight, { ...flight, amount: 90 })).toBeNull();
  });

  it('dos cargos del banco (sin hora) solo si son del mismo día', () => {
    const a = { ...base, timeKnown: false };
    expect(duplicateReason(a, { ...a })).toBe('same');
    expect(duplicateReason(a, { ...a, spent_at: '2026-03-11T15:00:00.000Z' })).toBeNull();
  });
});

describe('al leer un recibo', () => {
  it('avisa del segundo recibo de Uber y del vuelo ya anotado', () => {
    const list = [
      exp('uber', { amount: 18.4, merchant_name: 'Uber', spent_at: '2026-03-10T15:00:00.000Z' }),
      exp('vuelo', { name: 'Vuelo Montreal → París', amount: 640, currency: 'EUR', spent_at: '2026-03-12T10:00:00.000Z' }),
    ];
    const name = (e: { merchant_name?: string | null }) => e.merchant_name ?? null;
    const uber = findDuplicates({ amount: 21.9, currency: 'CAD', spent_at: '2026-03-10T15:20:00.000Z', merchant: 'UBER *TRIP' }, list, name);
    expect(uber.map((d) => [d.item.id, d.reason])).toEqual([['uber', 'time']]);
    const flight = findDuplicates(
      { amount: 700, currency: 'USD', spent_at: '2026-03-12T22:00:00.000Z', merchant: 'Air France', text: 'Montreal → Paris' },
      list,
      name,
    );
    expect(flight.map((d) => [d.item.id, d.reason])).toEqual([['vuelo', 'route']]);
  });
});

describe('al importar un extracto', () => {
  function setup() {
    const store = new LocalStore(new MemoryKV(), () => new Date('2026-03-20T12:00:00Z'));
    store.settings.userId = 'u1';
    store.insert('categories', cat('tra', 'Transporte'));
    const account = store.insert('bank_accounts', {
      id: 'acc', name: 'RBC', institution: 'rbc', kind: 'credit', currency: 'CAD', ignored_refs: [],
    }) as BankAccount;
    let n = 0;
    return { store, account, ctx: { store, account, userId: 'u1' }, newId: () => `id${++n}` };
  }

  it('marca el cargo repetido del archivo y el vuelo ya anotado en otra moneda', () => {
    const { store, ctx } = setup();
    store.insert('expenses', exp('vuelo', { name: 'Vuelo YUL → CDG', amount: 640, currency: 'EUR', base_currency: 'CAD', amount_base: null, spent_at: '2026-03-05T14:00:00.000Z' }));
    const p = buildProposals(ctx, [
      { ref: '1', date: '2026-03-05', amount: -935.2, description: 'AIR CANADA YUL-CDG' },
      { ref: '2', date: '2026-03-08', amount: -18.4, description: 'UBER *TRIP' },
      { ref: '3', date: '2026-03-08', amount: -18.4, description: 'UBER *TRIP' },
      { ref: '4', date: '2026-03-09', amount: -18.4, description: 'UBER *TRIP' },
    ]);
    expect(p.map((x) => x.action)).toEqual(['new', 'new', 'new', 'new']);
    expect(p[0].similar).toEqual([{ reason: 'route', expenseId: 'vuelo' }]);
    expect(p[1].similar).toEqual([]);
    // solo el segundo del mismo día; el del día siguiente es otro viaje
    expect(p[2].similar).toEqual([{ reason: 'same', key: 'acc:2' }]);
    expect(p[3].similar).toEqual([]);
  });

  it('el mismo cargo ya importado desde otra cuenta', () => {
    const { store, ctx } = setup();
    store.insert('expenses', exp('otro', { name: 'Uber', amount: 18.4, source: 'bank', bank_ref: 'debit:9', spent_at: '2026-03-08T16:00:00.000Z' }));
    const p = buildProposals(ctx, [{ ref: '1', date: '2026-03-08', amount: -18.4, description: 'UBER *TRIP' }]);
    expect(p[0].action).toBe('new');
    expect(p[0].similar).toEqual([{ reason: 'same', expenseId: 'otro' }]);
  });

  it('ignorar un duplicado no enseña una regla de ignorar ese comercio', () => {
    const { store, ctx, newId } = setup();
    const p = buildProposals(ctx, [
      { ref: '1', date: '2026-03-08', amount: -18.4, description: 'UBER *TRIP' },
      { ref: '2', date: '2026-03-08', amount: -18.4, description: 'UBER *TRIP' },
    ]);
    p[1] = { ...p[1], action: 'ignore', asDuplicate: true };
    const sum = applyImport(ctx, p, { newId, baseCurrency: 'CAD' });
    expect(sum).toMatchObject({ created: 1, ignored: 1, duplicates: 1, learned: 0 });
    expect(store.all('bank_rules')).toEqual([]);
  });
});
