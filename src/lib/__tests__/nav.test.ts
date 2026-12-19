import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ router: { canGoBack: () => false, back: vi.fn(), replace: vi.fn() } }));

const { parentHref, tabFor } = await import('../nav');

describe('navegación', () => {
  it('vista padre de cada pantalla anidada (flecha de volver sin historial)', () => {
    expect(parentHref('event/[id]', { id: 'e1' })).toBe('/events');
    expect(parentHref('group/[id]', { id: 'g1' })).toBe('/groups');
    expect(parentHref('join')).toBe('/groups');
    expect(parentHref('expense/[id]', { id: 'x', event: 'e1' })).toBe('/event/e1');
    expect(parentHref('expense/[id]', { id: 'x', group: 'g1' })).toBe('/group/g1');
    expect(parentHref('expense/[id]', { id: 'x' })).toBe('/');
    expect(parentHref('breakdown', { event: 'e1' })).toBe('/event/e1');
    expect(parentHref('breakdown', {})).toBe('/balances');
    expect(parentHref('projection')).toBe('/balances');
    expect(parentHref('report', { month: '2026-11' })).toBe('/reports');
    expect(parentHref('reports', {})).toBe('/balances');
    expect(parentHref('goals')).toBe('/balances');
    expect(parentHref('categories')).toBe('/settings');
    expect(parentHref('bank/index')).toBe('/settings');
    // recibos escaneados en lote: se llega desde un gasto nuevo
    expect(parentHref('scans')).toBe('/');
    expect(parentHref('bank/review')).toBe('/bank');
  });

  it('pestaña marcada en el menú', () => {
    expect(tabFor('/')).toBe('/');
    expect(tabFor('/expense/new')).toBe('/');
    expect(tabFor('/scans')).toBe('/');
    expect(tabFor('/event/e1')).toBe('/events');
    expect(tabFor('/events/')).toBe('/events');
    expect(tabFor('/group/g1')).toBe('/groups');
    expect(tabFor('/breakdown')).toBe('/balances');
    expect(tabFor('/projection')).toBe('/balances');
    expect(tabFor('/report')).toBe('/balances');
    expect(tabFor('/reports')).toBe('/balances');
    expect(tabFor('/goals')).toBe('/balances');
    expect(tabFor('/categories')).toBe('/settings');
    expect(tabFor('/bank/rules')).toBe('/settings');
  });
});
