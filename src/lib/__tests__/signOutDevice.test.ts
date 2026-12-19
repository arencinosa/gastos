import { describe, expect, it, vi } from 'vitest';
import { signOutDevice } from '../signOutDevice';

type Listener = (event: string) => void;

/** Imita a Supabase: con «local» borra la sesión (SIGNED_OUT) y después avisa al servidor. */
function fakeAuth(opts: { error?: { message: string } | null; sessionLeft?: boolean; emitSignedOut?: boolean; server?: Promise<void> }) {
  const listeners = new Set<Listener>();
  const unsubscribe = vi.fn();
  const auth = {
    onAuthStateChange: vi.fn((cb: Listener) => {
      listeners.add(cb);
      return { data: { subscription: { unsubscribe: () => (listeners.delete(cb), unsubscribe()) } } };
    }),
    signOut: vi.fn(async () => {
      if (opts.emitSignedOut !== false) for (const l of [...listeners]) l('SIGNED_OUT');
      await (opts.server ?? Promise.resolve());
      return { error: opts.error ?? null };
    }),
    getSession: vi.fn(async () => ({ data: { session: opts.sessionLeft ? {} : null }, error: null })),
  };
  return { auth, unsubscribe };
}

describe('cerrar la sesión de este dispositivo', () => {
  it('cierra solo en este dispositivo', async () => {
    const { auth, unsubscribe } = fakeAuth({});
    expect(await signOutDevice(auth as never)).toEqual({ error: null });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('no espera al servidor: sin conexión termina en cuanto se borra la sesión del dispositivo', async () => {
    const never = new Promise<void>(() => undefined);
    const { auth } = fakeAuth({ server: never });
    expect(await signOutDevice(auth as never)).toEqual({ error: null });
  });

  it('si el servidor falla pero la sesión del dispositivo ya no está, se da por cerrada', async () => {
    const { auth } = fakeAuth({ error: { message: 'Sin respuesta del servidor en 45 s' }, emitSignedOut: false });
    expect(await signOutDevice(auth as never)).toEqual({ error: null });
  });

  it('si la sesión sigue guardada en el dispositivo, es un fallo', async () => {
    const { auth } = fakeAuth({ error: { message: 'no se pudo' }, sessionLeft: true, emitSignedOut: false });
    expect(await signOutDevice(auth as never)).toEqual({ error: 'no se pudo' });
  });
});
