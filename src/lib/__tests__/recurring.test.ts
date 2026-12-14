import { describe, expect, it } from 'vitest';
import { combineLocal } from '../dates';
import { dueDates, generateRecurring, nextDate, occurrence, occurrenceId, templateFrom } from '../recurring';
import { LocalStore } from '../store';
import type { RecurringExpense } from '../types';
import { exp, MemoryKV } from './helpers';

async function newStore() {
  const s = new LocalStore(new MemoryKV());
  await s.load();
  s.setSettings({ userId: 'u1', baseCurrency: 'CAD' });
  return s;
}

const rent = (extra: Partial<RecurringExpense> = {}): RecurringExpense => ({
  id: 'r1',
  owner_id: 'u1',
  group_id: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  frequency: 'monthly',
  interval: 1,
  start_date: '2026-01-31',
  end_date: null,
  time: '09:00',
  last_date: '2026-01-31',
  paused: false,
  template: templateFrom(exp('x0', { name: 'Alquiler', amount: 1500, currency: 'CAD' })),
  ...extra,
});

describe('fechas de las repeticiones', () => {
  it('mensual: mismo día del mes, o el último si el mes es más corto', () => {
    expect([0, 1, 2, 3].map((n) => occurrence('2026-01-31', 'monthly', 1, n))).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
    expect(occurrence('2026-11-15', 'monthly', 3, 1)).toBe('2027-02-15');
    expect(occurrence('2024-02-29', 'yearly', 1, 1)).toBe('2025-02-28');
    expect(occurrence('2026-12-14', 'weekly', 2, 2)).toBe('2027-01-11');
  });

  it('pendientes hasta hoy, sin repetir las ya creadas y respetando el fin', () => {
    const r = rent();
    expect(dueDates(r, '2026-04-15')).toEqual(['2026-02-28', '2026-03-31']);
    expect(dueDates({ ...r, end_date: '2026-03-01' }, '2026-04-15')).toEqual(['2026-02-28']);
    expect(nextDate({ ...r, last_date: '2026-03-31' })).toBe('2026-04-30');
    expect(nextDate({ ...r, end_date: '2026-02-01' })).toBeNull();
  });

  it('id estable con formato UUID', () => {
    const id = occurrenceId('r1', '2026-02-28');
    expect(id).toBe(occurrenceId('r1', '2026-02-28'));
    expect(id).not.toBe(occurrenceId('r1', '2026-03-31'));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('creación de los gastos', () => {
  it('anota cada periodo una sola vez y no rehace los borrados', async () => {
    const s = await newStore();
    s.insert('recurring', rent());
    expect(generateRecurring(s, new Date(2026, 3, 15))).toBe(2);
    const made = s.all('expenses').sort((a, b) => a.spent_at.localeCompare(b.spent_at));
    expect(made.map((e) => e.spent_at)).toEqual([combineLocal('2026-02-28', '09:00'), combineLocal('2026-03-31', '09:00')]);
    expect(made[0]).toMatchObject({ name: 'Alquiler', amount: 1500, amount_base: 1500, recurring_id: 'r1', group_id: null });
    expect(s.get('recurring', 'r1')!.last_date).toBe('2026-03-31');
    // la fecha de la repetición como última edición: un cambio a mano siempre gana
    expect(made[0].updated_at).toBe(made[0].spent_at);

    expect(generateRecurring(s, new Date(2026, 3, 20))).toBe(0);
    s.remove('expenses', made[1].id);
    s.update('recurring', 'r1', { last_date: '2026-02-28' }); // p. ej. otro dispositivo con datos viejos
    expect(generateRecurring(s, new Date(2026, 3, 20))).toBe(0);
    expect(s.all('expenses')).toHaveLength(1);
  });

  it('en pausa o de un grupo que no está en el dispositivo, espera', async () => {
    const s = await newStore();
    s.insert('recurring', rent({ paused: true }));
    s.insert('recurring', rent({ id: 'r2', template: { ...rent().template, group_id: 'g1' } }));
    expect(generateRecurring(s, new Date(2026, 3, 15))).toBe(0);
    s.setSettings({ groups: [{ id: 'g1', name: 'Piso', base_currency: 'CAD', created_by: 'u1', members: [] }] });
    expect(generateRecurring(s, new Date(2026, 3, 15))).toBe(2);
    expect(s.all('expenses').every((e) => e.group_id === 'g1')).toBe(true);
  });

  it('en otra moneda deja la conversión para la sincronización', async () => {
    const s = await newStore();
    s.insert('recurring', rent({ template: { ...rent().template, currency: 'USD', amount: 20 } }));
    generateRecurring(s, new Date(2026, 1, 28));
    expect(s.all('expenses')[0]).toMatchObject({ currency: 'USD', base_currency: 'CAD', fx_rate: null, amount_base: null });
  });

  it('al iniciar sesión la plantilla pasa a ser del usuario', async () => {
    const s = new LocalStore(new MemoryKV());
    await s.load();
    s.insert('recurring', { ...rent(), owner_id: null, template: { ...rent().template, paid_by: null } } as never);
    s.adoptLocalData('u9');
    expect(s.get('recurring', 'r1')).toMatchObject({ owner_id: 'u9', template: { paid_by: 'u9' } });
  });
});
