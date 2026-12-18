import { describe, expect, it } from 'vitest';
import { randomBytes } from '@noble/hashes/utils.js';
import { restorePending, stashPending, unsyncedIn } from '../pendingStash';
import { LocalStore } from '../store';
import { exp, MemoryKV } from './helpers';

const U1 = 'user-1';
const U2 = 'user-2';

async function signedIn(kv: MemoryKV, userId: string) {
  const s = new LocalStore(kv);
  await s.load();
  s.setSettings({ userId });
  return s;
}

describe('cerrar sesión de todas formas', () => {
  it('los cambios sin subir vuelven como pendientes cuando la misma persona entra otra vez', async () => {
    const kv = new MemoryKV();
    const key = randomBytes(32);
    const s = await signedIn(kv, U1);
    s.applyRemote('expenses', [exp('subido', { owner_id: U1 })]);
    s.insert('expenses', exp('sin-subir', { owner_id: U1, name: 'Taxi' }) as never);
    s.update('expenses', 'subido', { name: 'editado sin conexión' } as never);
    s.setSettings({ pendingUploads: [{ id: 'foto-1', groupId: null }] });
    expect(unsyncedIn(s)).toBe(3);

    expect(await stashPending(s, kv, U1, key)).toBe(3);
    await s.reset();
    expect(s.all('expenses')).toEqual([]);
    // lo guardado no se puede leer sin la clave
    const raw = await kv.getItem(`gastos:pendiente:${U1}`);
    expect(raw).toBeTruthy();
    expect(raw).not.toContain('Taxi');

    // entra otra persona: no recupera nada y lo guardado sigue ahí
    s.setSettings({ userId: U2 });
    expect(await restorePending(s, kv, U2, randomBytes(32))).toBe(0);
    expect(await restorePending(s, kv, U1, randomBytes(32))).toBe(0);
    expect(await kv.getItem(`gastos:pendiente:${U1}`)).toBeTruthy();
    await s.reset();

    // vuelve la primera: todo vuelve como pendiente y lo guardado se borra
    s.setSettings({ userId: U1 });
    expect(await restorePending(s, kv, U1, key)).toBe(3);
    expect(s.pending('expenses').map((e) => e.id).sort()).toEqual(['sin-subir', 'subido']);
    expect(s.get('expenses', 'subido')?.name).toBe('editado sin conexión');
    expect(s.settings.pendingUploads).toEqual([{ id: 'foto-1', groupId: null }]);
    expect(await kv.getItem(`gastos:pendiente:${U1}`)).toBeNull();
  });

  it('se une con lo guardado otra vez y no pisa una versión más reciente', async () => {
    const kv = new MemoryKV();
    const key = randomBytes(32);
    const s = await signedIn(kv, U1);
    s.insert('expenses', exp('a', { owner_id: U1, name: 'primera', updated_at: '2026-12-01T00:00:00.000Z' }) as never);
    await stashPending(s, kv, U1, key);
    await s.reset();
    s.setSettings({ userId: U1 });
    s.insert('expenses', exp('b', { owner_id: U1 }) as never);
    await stashPending(s, kv, U1, key);
    await s.reset();
    s.setSettings({ userId: U1 });
    // el dispositivo ya trae una versión más nueva de «a» (p. ej. bajada del servidor)
    s.applyRemote('expenses', [exp('a', { owner_id: U1, name: 'del servidor', updated_at: '2026-12-10T00:00:00.000Z' })]);
    expect(await restorePending(s, kv, U1, key)).toBe(1);
    expect(s.get('expenses', 'a')?.name).toBe('del servidor');
    expect(s.pending('expenses').map((e) => e.id)).toEqual(['b']);
  });
});
