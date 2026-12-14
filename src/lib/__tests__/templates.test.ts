import { describe, expect, it } from 'vitest';
import { LocalStore } from '../store';
import { findTemplate, markTemplateUsed, saveTemplate, sortTemplates, templateShare, type TemplateFields } from '../templates';
import { OPTIONAL_TABLES, TABLES, type GroupInfo } from '../types';
import { MemoryKV } from './helpers';

let n = 0;
const newId = () => `t${++n}`;

const fields = (extra: Partial<TemplateFields> = {}): TemplateFields => ({
  name: 'Café',
  amount: 3.5,
  currency: 'CAD',
  category_id: 'caf',
  merchant_name: ' Tim Hortons ',
  note: '  ',
  share_group_id: null,
  paid_by: 'u1',
  split: { mode: 'equal', shares: [{ user_id: 'u1', value: 1 }] },
  spread_days: 1,
  exclude_from_average: false,
  ...extra,
});

const group: GroupInfo = {
  id: 'g1',
  name: 'Piso',
  base_currency: 'CAD',
  created_by: 'u1',
  members: [
    { user_id: 'u1', display_name: 'Yo', role: 'owner' },
    { user_id: 'u2', display_name: 'Ana', role: 'member' },
  ],
};

describe('plantillas de gastos', () => {
  it('se sincronizan como tabla opcional', () => {
    expect(TABLES).toContain('expense_templates');
    expect(OPTIONAL_TABLES).toContain('expense_templates');
  });

  it('guardar limpia los datos y sin grupo descarta el reparto', () => {
    const store = new LocalStore(new MemoryKV());
    const tpl = saveTemplate(store, fields(), newId);
    expect(tpl).toMatchObject({
      name: 'Café',
      amount: 3.5,
      merchant_name: 'Tim Hortons',
      note: null,
      paid_by: null,
      split: null,
      spread_days: null,
      exclude_from_average: null,
      uses: 0,
      last_used_at: null,
      group_id: null,
    });
    expect(() => saveTemplate(store, fields({ name: '  ' }), newId)).toThrow();
  });

  it('el mismo nombre actualiza la plantilla y conserva los usos', () => {
    const store = new LocalStore(new MemoryKV());
    const first = saveTemplate(store, fields(), newId);
    markTemplateUsed(store, first.id, new Date('2026-12-01T10:00:00Z'));
    const again = saveTemplate(store, fields({ name: 'café ', amount: 4 }), newId);
    expect(again.id).toBe(first.id);
    expect(again.amount).toBe(4);
    expect(again.uses).toBe(1);
    expect(store.all('expense_templates')).toHaveLength(1);
    expect(findTemplate(store, 'CAFÉ')?.id).toBe(first.id);
  });

  it('las más usadas primero, luego la más reciente; las borradas no aparecen', () => {
    const store = new LocalStore(new MemoryKV());
    const a = saveTemplate(store, fields({ name: 'Alquiler' }), newId);
    const b = saveTemplate(store, fields({ name: 'Metro' }), newId);
    const c = saveTemplate(store, fields({ name: 'Café' }), newId);
    const d = saveTemplate(store, fields({ name: 'Bus' }), newId);
    markTemplateUsed(store, b.id, new Date('2026-12-01T10:00:00Z'));
    markTemplateUsed(store, b.id, new Date('2026-12-02T10:00:00Z'));
    markTemplateUsed(store, c.id, new Date('2026-12-03T10:00:00Z'));
    markTemplateUsed(store, a.id, new Date('2026-12-04T10:00:00Z'));
    store.remove('expense_templates', d.id);
    markTemplateUsed(store, d.id); // borrada: no cuenta
    expect(sortTemplates(store.all('expense_templates', true)).map((x) => x.name)).toEqual(['Metro', 'Alquiler', 'Café']);
  });

  it('el reparto solo se aplica si sigues en el grupo y con los mismos miembros', () => {
    const split = { mode: 'equal' as const, shares: [{ user_id: 'u1', value: 1 }, { user_id: 'u2', value: 1 }] };
    expect(templateShare({ share_group_id: 'g1', split, paid_by: 'u2' }, [group])).toEqual({ group, split, paidBy: 'u2' });
    expect(templateShare({ share_group_id: 'g1', split, paid_by: 'u2' }, [])).toBeNull();
    expect(templateShare({ share_group_id: null, split: null, paid_by: null }, [group])).toBeNull();
    const gone = { mode: 'equal' as const, shares: [{ user_id: 'u1', value: 1 }, { user_id: 'u3', value: 1 }] };
    expect(templateShare({ share_group_id: 'g1', split: gone, paid_by: 'u3' }, [group])).toEqual({ group, split: null, paidBy: null });
  });

  it('al iniciar sesión se adoptan y siguen la categoría fusionada', () => {
    const store = new LocalStore(new MemoryKV());
    store.insert('categories', { id: 'mine', owner_id: 'u1', name: 'Cafés', icon: null, color: null, sort_order: 0, archived: false });
    store.insert('categories', { id: 'local', name: 'Cafés', icon: null, color: null, sort_order: 0, archived: false });
    const tpl = saveTemplate(store, fields({ category_id: 'local' }), newId);
    store.adoptLocalData('u1');
    expect(store.get('expense_templates', tpl.id)).toMatchObject({ owner_id: 'u1', category_id: 'mine' });
  });
});
