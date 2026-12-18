import { describe, expect, it, vi } from 'vitest';
import { signOutDevice } from '../signOutDevice';

function fakeAuth(opts: { error: { message: string } | null; sessionLeft: boolean }) {
  return {
    signOut: vi.fn(async () => ({ error: opts.error })),
    getSession: vi.fn(async () => ({ data: { session: opts.sessionLeft ? {} : null }, error: null })),
  } as never;
}

describe('cerrar la sesión de este dispositivo', () => {
  it('cierra solo en este dispositivo, sin depender del servidor', async () => {
    const auth = fakeAuth({ error: null, sessionLeft: false }) as { signOut: ReturnType<typeof vi.fn> };
    expect(await signOutDevice(auth as never)).toEqual({ error: null });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('sin conexión se cierra igual: el servidor no responde pero la sesión del dispositivo ya se borró', async () => {
    const auth = fakeAuth({ error: { message: 'Sin respuesta del servidor en 45 s' }, sessionLeft: false });
    expect(await signOutDevice(auth)).toEqual({ error: null });
  });

  it('si la sesión sigue guardada en el dispositivo, es un fallo', async () => {
    const auth = fakeAuth({ error: { message: 'no se pudo' }, sessionLeft: true });
    expect(await signOutDevice(auth)).toEqual({ error: 'no se pudo' });
  });
});
