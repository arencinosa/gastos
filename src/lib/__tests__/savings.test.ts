import { describe, expect, it } from 'vitest';
import { contributionsNewestFirst, goalStart, goalStatus, sortGoals, totalSaved } from '../savings';
import type { SavingsGoal } from '../types';

const goal = (extra: Partial<SavingsGoal> = {}): SavingsGoal => ({
  id: 'g1',
  owner_id: 'u1',
  group_id: null,
  created_at: '2026-01-01T10:00:00.000Z',
  updated_at: '2026-01-01T10:00:00.000Z',
  deleted_at: null,
  name: 'Viaje a Japón',
  target: 1200,
  currency: 'CAD',
  deadline: null,
  contributions: [],
  ...extra,
});

const c = (date: string, amount: number) => ({ id: `${date}:${amount}`, date, amount });

describe('objetivos de ahorro', () => {
  it('suma aportes y retiradas', () => {
    expect(totalSaved([c('2026-01-05', 100.1), c('2026-02-05', 200.2), c('2026-02-10', -50)])).toBe(250.3);
  });

  it('progreso, lo que falta y lo aportado este mes', () => {
    const s = goalStatus(goal({ contributions: [c('2026-01-05', 300), c('2026-02-03', 100), c('2026-02-20', 50)] }), '2026-02-25');
    expect(s.saved).toBe(450);
    expect(s.remaining).toBe(750);
    expect(s.fraction).toBeCloseTo(0.375);
    expect(s.thisMonth).toBe(150);
    expect(s.reached).toBe(false);
    expect(s.tone).toBe('open');
    expect(s.perMonth).toBeNull();
  });

  it('sin fecha límite estima cuándo se alcanzará al ritmo actual', () => {
    // 600 en ~2 meses -> ~300 al mes -> faltan 600 -> ~2 meses más
    const s = goalStatus(goal({ contributions: [c('2026-01-01', 300), c('2026-02-01', 300)] }), '2026-03-02');
    expect(s.projected).not.toBeNull();
    expect(s.projected! > '2026-04-25' && s.projected! < '2026-05-10').toBe(true);
    expect(goalStatus(goal(), '2026-03-02').projected).toBeNull();
  });

  it('con fecha límite: cuánto apartar al mes y si vas al ritmo', () => {
    const g = goal({ deadline: '2026-12-31', contributions: [c('2026-01-01', 600)] });
    const ahead = goalStatus(g, '2026-03-01');
    expect(ahead.tone).toBe('on_track');
    expect(ahead.daysLeft).toBe(305);
    // faltan 600 en ~10 meses
    expect(ahead.perMonth).toBeGreaterThan(55);
    expect(ahead.perMonth).toBeLessThan(65);
    const behind = goalStatus(g, '2026-08-01');
    expect(behind.tone).toBe('behind');
    expect(behind.expected).toBeGreaterThan(600);
  });

  it('fecha límite pasada sin llegar, o meta conseguida', () => {
    const late = goalStatus(goal({ deadline: '2026-02-01', contributions: [c('2026-01-10', 100)] }), '2026-02-10');
    expect(late.tone).toBe('overdue');
    expect(late.daysLeft).toBe(-9);
    expect(late.perMonth).toBe(1100);
    const done = goalStatus(goal({ deadline: '2026-02-01', contributions: [c('2026-01-10', 1300)] }), '2026-02-10');
    expect(done.tone).toBe('reached');
    expect(done.fraction).toBe(1);
    expect(done.remaining).toBe(0);
    expect(done.perMonth).toBeNull();
  });

  it('el inicio es la creación o el primer aporte si es anterior', () => {
    expect(goalStart(goal())).toBe('2026-01-01');
    expect(goalStart(goal({ contributions: [c('2025-11-20', 10)] }))).toBe('2025-11-20');
  });

  it('ordena activos por fecha límite, luego conseguidos y archivados', () => {
    const a = goal({ id: 'a', name: 'A', deadline: '2026-09-01' });
    const b = goal({ id: 'b', name: 'B', deadline: '2026-06-01' });
    const n = goal({ id: 'n', name: 'Sin fecha' });
    const done = goal({ id: 'd', name: 'Hecho', contributions: [c('2026-01-02', 1200)] });
    const arch = goal({ id: 'x', name: 'Archivado', archived: true });
    expect(sortGoals([arch, done, n, a, b], '2026-03-01').map((g) => g.id)).toEqual(['b', 'a', 'n', 'd', 'x']);
  });

  it('aportes del más reciente al más antiguo', () => {
    expect(contributionsNewestFirst(goal({ contributions: [c('2026-01-01', 1), c('2026-03-01', 2), c('2026-02-01', 3)] })).map((x) => x.amount)).toEqual([2, 3, 1]);
  });
});
