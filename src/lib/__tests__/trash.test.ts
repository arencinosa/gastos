import { describe, expect, it, vi } from 'vitest';
import { LocalStore } from '../store';
import { daysLeft, emptyTrash, expireTrash, purgeExpense, restoreExpense, trashExpense, trashExpenses, trashItems } from '../trash';
import { exp, MemoryKV } from './helpers';

const DAY = 86_400_000;

async function storeAt(now: { t: Date }) {
  const s = new LocalStore(new MemoryKV(), () => now.t);
  await s.load();
  s.setSettings({ userId: 'u1' });
  return s;
}

describe('papelera', () => {
  it('un gasto borrado va a la papelera y se recupera tal como estaba', async () => {
    const now = { t: new Date('2026-12-01T10:00:00Z') };
    const s = await storeAt(now);
    s.insert('expenses', exp('a', { receipt_id: 'r1', receipt_mime: 'image/jpeg' }));
    trashExpense(s, 'a');
    expect(s.all('expenses')).toHaveLength(0);
    expect(trashItems(s, now.t).map((e) => e.id)).toEqual(['a']);
    expect(daysLeft(s.get('expenses', 'a')!, now.t)).toBe(30);

    now.t = new Date('2026-12-02T10:00:00Z');
    expect(restoreExpense(s, 'a')).toBe(true);
    const back = s.get('expenses', 'a')!;
    expect(back.deleted_at).toBeNull();
    expect(back.receipt_id).toBe('r1');
    expect(back.updated_at).toBe('2026-12-02T10:00:00.000Z');
    expect(s.pending('expenses').map((e) => e.id)).toEqual(['a']);
    expect(trashItems(s, now.t)).toEqual([]);
  });

  it('ordena de lo último borrado a lo primero y oculta lo que pasó de 30 días', async () => {
    const now = { t: new Date('2026-11-01T00:00:00Z') };
    const s = await storeAt(now);
    for (const id of ['viejo', 'b', 'c']) s.insert('expenses', exp(id));
    trashExpense(s, 'viejo');
    now.t = new Date('2026-11-20T00:00:00Z');
    trashExpense(s, 'b');
    now.t = new Date('2026-11-25T00:00:00Z');
    trashExpense(s, 'c');
    const today = new Date('2026-12-05T00:00:00Z');
    expect(trashItems(s, today).map((e) => e.id)).toEqual(['c', 'b']);
    expect(daysLeft(s.get('expenses', 'b')!, today)).toBe(15);
  });

  it('borrar para siempre quita el recibo y lo saca de la papelera', async () => {
    const now = { t: new Date('2026-12-01T10:00:00Z') };
    const s = await storeAt(now);
    s.insert('expenses', exp('a', { receipt_id: 'r1', group_id: 'g1' }));
    s.insert('expenses', exp('b'));
    trashExpense(s, 'a');
    trashExpense(s, 'b');
    const del = vi.fn(async () => undefined);
    await purgeExpense(s, 'a', del, now.t);
    expect(del).toHaveBeenCalledWith('r1', 'u1', 'g1');
    const a = s.get('expenses', 'a')!;
    expect(a.purged_at).toBe('2026-12-01T10:00:00.000Z');
    expect(a.receipt_id).toBeNull();
    expect(a.deleted_at).not.toBeNull();
    expect(restoreExpense(s, 'a')).toBe(false);
    expect(trashItems(s, now.t).map((e) => e.id)).toEqual(['b']);

    expect(await emptyTrash(s, del, now.t)).toBe(1);
    expect(trashItems(s, now.t)).toEqual([]);
    expect(del).toHaveBeenCalledTimes(1); // b no tenía recibo
  });

  it('al caducar se borran los recibos de lo que lleva más de 30 días', async () => {
    const now = { t: new Date('2026-10-01T00:00:00Z') };
    const s = await storeAt(now);
    s.insert('expenses', exp('viejo', { receipt_id: 'r1' }));
    s.insert('expenses', exp('viejoSinRecibo'));
    s.insert('expenses', exp('nuevo', { receipt_id: 'r2' }));
    trashExpense(s, 'viejo');
    trashExpense(s, 'viejoSinRecibo');
    now.t = new Date('2026-11-20T00:00:00Z');
    trashExpense(s, 'nuevo');
    const del = vi.fn(async () => undefined);
    const later = new Date('2026-11-21T00:00:00Z');
    expect(await expireTrash(s, del, later)).toBe(1);
    expect(del).toHaveBeenCalledWith('r1', 'u1', null);
    expect(s.get('expenses', 'viejo')!.purged_at).toBeTruthy();
    // sin recibo no hace falta tocarlo: basta con que ya no se muestre
    expect(s.get('expenses', 'viejoSinRecibo')!.purged_at).toBeUndefined();
    expect(s.get('expenses', 'nuevo')!.receipt_id).toBe('r2');
    expect(later.getTime() - Date.parse(s.get('expenses', 'nuevo')!.deleted_at!)).toBeLessThan(2 * DAY);
  });

  it('un fallo al borrar el recibo no impide vaciar la papelera', async () => {
    const now = { t: new Date('2026-12-01T10:00:00Z') };
    const s = await storeAt(now);
    s.insert('expenses', exp('a', { receipt_id: 'r1' }));
    trashExpense(s, 'a');
    await emptyTrash(s, async () => Promise.reject(new Error('sin conexión')), now.t);
    expect(trashItems(s, now.t)).toEqual([]);
  });

  it('borra varios a la vez y devuelve solo los que movió, para poder deshacerlo', async () => {
    const now = { t: new Date('2026-12-01T10:00:00Z') };
    const s = await storeAt(now);
    for (const id of ['a', 'b', 'c', 'ya']) s.insert('expenses', exp(id));
    trashExpense(s, 'ya');
    const moved = trashExpenses(s, new Set(['a', 'b', 'ya', 'no-existe']));
    expect(moved).toEqual(['a', 'b']);
    expect(s.all('expenses').map((e) => e.id)).toEqual(['c']);
    expect(trashItems(s, now.t).map((e) => e.id).sort()).toEqual(['a', 'b', 'ya']);
    for (const id of moved) restoreExpense(s, id);
    expect(s.all('expenses').map((e) => e.id).sort()).toEqual(['a', 'b', 'c']);
  });
});
