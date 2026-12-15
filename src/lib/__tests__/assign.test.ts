import { describe, expect, it } from 'vitest';
import { discoverForEvent, eventPatch, eventWindow, groupBlock, groupPatch } from '../assign';
import type { GroupInfo, TripEvent } from '../types';
import { cat, ev, exp } from './helpers';

const group: GroupInfo = {
  id: 'g1',
  name: 'Casa',
  base_currency: 'CAD',
  created_by: 'u1',
  members: [
    { user_id: 'u1', display_name: 'Ana', role: 'owner' },
    { user_id: 'u2', display_name: 'Beto', role: 'member' },
  ],
};
const lookup = {
  category: (id: string | null) => (id === 'c1' ? cat('c1', 'Mercado', { icon: '🛒' }) : undefined),
  merchant: (id: string | null) => (id === 'm1' ? 'IGA' : null),
};

describe('asignar a un evento', () => {
  const paris: TripEvent = { ...ev('e1', 'París', '2026-11-10', '2026-11-15'), base_currency: 'EUR' };

  it('cambia el evento y descarta el importe en otra moneda de evento', () => {
    const e = exp('x', { event_id: 'e0', event_currency: 'USD', event_fx_rate: 0.7, amount_event: 7 });
    expect(eventPatch(e, paris)).toEqual({ event_id: 'e1', event_currency: null, event_fx_rate: null, amount_event: null });
  });

  it('conserva el importe si la moneda del evento es la misma', () => {
    const e = exp('x', { event_id: 'e0', event_currency: 'EUR', event_fx_rate: 0.66, amount_event: 6.6 });
    expect(eventPatch(e, paris)).toEqual({ event_id: 'e1' });
  });

  it('no cambia nada si ya está en el evento; null lo saca', () => {
    expect(eventPatch(exp('x', { event_id: 'e1' }), paris)).toBeNull();
    expect(eventPatch(exp('x', { event_id: 'e1' }), null)).toMatchObject({ event_id: null });
  });
});

describe('asignar a un grupo', () => {
  it('reparte a partes iguales y copia categoría y comercio', () => {
    const e = exp('x', { category_id: 'c1', merchant_id: 'm1' });
    expect(groupPatch(e, group, 'u1', lookup)).toMatchObject({
      group_id: 'g1',
      paid_by: 'u1',
      split: { mode: 'equal', shares: [{ user_id: 'u1', value: 1 }, { user_id: 'u2', value: 1 }] },
      category_snapshot: { name: 'Mercado', icon: '🛒', color: null },
      merchant_name: 'IGA',
    });
  });

  it('si quien pagó no es miembro, pagaste tú', () => {
    expect(groupPatch(exp('x', { paid_by: 'u9' }), group, 'u1', lookup)?.paid_by).toBe('u1');
  });

  it('sacarlo del grupo borra el reparto', () => {
    const e = exp('x', { group_id: 'g1', split: { mode: 'equal', shares: [] }, merchant_name: 'IGA' });
    expect(groupPatch(e, null, 'u1', lookup)).toMatchObject({ group_id: null, split: null, merchant_name: null, paid_by: 'u1' });
    expect(groupPatch(e, group, 'u1', lookup)).toBeNull();
  });

  it('solo quien lo creó lo mueve; los pagos no se mueven', () => {
    expect(groupBlock(exp('x'), 'u1')).toBeNull();
    expect(groupBlock(exp('x', { owner_id: null }), null)).toBeNull();
    expect(groupBlock(exp('x', { owner_id: 'u2' }), 'u1')).toBe('not_owner');
    expect(groupBlock(exp('x', { transfer_to: 'u2' }), 'u1')).toBe('transfer');
  });
});

describe('descubrir gastos de un evento', () => {
  const trip = ev('e1', 'Viaje', '2026-11-10', '2026-11-15');
  const other = ev('e2', 'Congreso', '2026-11-12', '2026-11-13');
  const events = (id: string | null) => (id === 'e2' ? other : id === 'e1' ? trip : undefined);
  const at = (day: string) => `${day}T12:00:00`;

  it('lista los de sus fechas que no están en él, marcando los que no tienen evento', () => {
    const list = discoverForEvent(
      trip,
      [
        exp('dentro', { spent_at: at('2026-11-12') }),
        exp('primero', { spent_at: at('2026-11-10') }),
        exp('otro', { spent_at: at('2026-11-13'), event_id: 'e2' }),
        exp('ya', { spent_at: at('2026-11-11'), event_id: 'e1' }),
        exp('antes', { spent_at: at('2026-11-09') }),
        exp('pago', { spent_at: at('2026-11-11'), transfer_to: 'u2' }),
        exp('borrado', { spent_at: at('2026-11-11'), deleted_at: '2026-11-20T00:00:00Z' }),
      ],
      events,
    );
    expect(list.map((c) => [c.e.id, c.suggested, c.otherEvent?.id ?? null])).toEqual([
      ['primero', true, null],
      ['dentro', true, null],
      ['otro', false, 'e2'],
    ]);
  });

  it('con margen incluye reservas previas', () => {
    expect(eventWindow(trip, 7, 7)).toEqual({ from: '2026-11-03', to: '2026-11-22' });
    const list = discoverForEvent(trip, [exp('reserva', { spent_at: at('2026-11-05') })], events, eventWindow(trip, 7, 0));
    // se lista, pero sin marcar: fuera de las fechas puede no ser del viaje
    expect(list.map((c) => [c.e.id, c.suggested])).toEqual([['reserva', false]]);
  });
});
