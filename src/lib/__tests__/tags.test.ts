import { describe, expect, it } from 'vitest';
import { expensesToCsv } from '../csv';
import { formatTags, hasTag, parseTags, splitTagQuery, tagKey, tagsInUse, toggleTagText } from '../tags';
import type { Expense } from '../types';

const exp = (id: string, tags: string[] | null, spent_at = '2026-12-10T12:00:00Z', extra: Partial<Expense> = {}) =>
  ({ id, tags, spent_at, deleted_at: null, ...extra }) as Expense;

describe('etiquetas', () => {
  it('lee el texto con o sin #, comas y repetidas', () => {
    expect(parseTags('#deducible #Trabajo')).toEqual(['deducible', 'Trabajo']);
    expect(parseTags('deducible, trabajo;  viaje')).toEqual(['deducible', 'trabajo', 'viaje']);
    expect(parseTags('#deducible #Deducible #DEDUCÍBLE')).toEqual(['deducible']);
    expect(parseTags('##x#y')).toEqual(['x', 'y']);
    expect(parseTags('   ')).toEqual([]);
    expect(parseTags('#' + 'a'.repeat(60))[0]).toHaveLength(40);
  });

  it('compara sin #, mayúsculas ni acentos', () => {
    expect(tagKey('#Médico')).toBe('medico');
    expect(hasTag(exp('a', ['Médico']), '#medico')).toBe(true);
    expect(hasTag(exp('a', null), 'medico')).toBe(false);
  });

  it('formatea y alterna desde las sugerencias', () => {
    expect(formatTags(['deducible', 'trabajo'])).toBe('#deducible #trabajo');
    expect(formatTags(null)).toBe('');
    expect(toggleTagText('#deducible', 'trabajo')).toBe('#deducible #trabajo');
    expect(toggleTagText('#deducible #trabajo', 'Deducible')).toBe('#trabajo');
  });

  it('lista las usadas, de la más usada a la menos, con la grafía más reciente', () => {
    const list = tagsInUse([
      exp('1', ['deducible', 'viaje'], '2026-12-01T00:00:00Z'),
      exp('2', ['Deducible'], '2026-12-05T00:00:00Z'),
      exp('3', ['trabajo']),
      exp('4', ['borrado'], '2026-12-01T00:00:00Z', { deleted_at: '2026-12-02T00:00:00Z' }),
    ]);
    expect(list).toEqual([
      { tag: 'Deducible', count: 2 },
      { tag: 'trabajo', count: 1 },
      { tag: 'viaje', count: 1 },
    ]);
  });

  it('separa las etiquetas del resto de la búsqueda', () => {
    expect(splitTagQuery('#deducible taxi')).toEqual({ tags: ['deducible'], text: 'taxi' });
    expect(splitTagQuery('cena #a #b ')).toEqual({ tags: ['a', 'b'], text: 'cena' });
    expect(splitTagQuery('sin etiquetas')).toEqual({ tags: [], text: 'sin etiquetas' });
  });

  it('se exportan en el CSV', () => {
    const e = exp('x1', ['deducible', 'trabajo'], '2026-12-10T12:00:00Z', {
      amount: 10,
      currency: 'CAD',
      base_currency: 'CAD',
      amount_base: 10,
      source: 'manual',
      fx_rate: null,
    });
    const csv = expensesToCsv([e], { categories: new Map(), merchants: new Map(), events: new Map() });
    const [head, row] = csv.replace('﻿', '').trim().split('\r\n');
    const col = head.split(',').indexOf('etiquetas');
    expect(col).toBeGreaterThan(0);
    expect(row.split(',')[col]).toBe('deducible trabajo');
  });
});
