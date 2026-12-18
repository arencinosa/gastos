import { createClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FetchTimeoutError, fetchWithTimeout } from '../fetchTimeout';
import { LocalStore } from '../store';
import { MemoryKV } from './helpers';

afterEach(() => vi.useRealTimers());

describe('fetch con tiempo límite', () => {
  it('una petición que nunca responde falla al pasar el tiempo', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const hang = ((_: unknown, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => undefined);
    }) as typeof fetch;
    const p = fetchWithTimeout(1000, hang)('https://x');
    const check = expect(p).rejects.toBeInstanceOf(FetchTimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await check;
    expect(signal?.aborted).toBe(true);
  });

  it('las que responden a tiempo pasan tal cual', async () => {
    const ok = (async () => new Response('hola')) as typeof fetch;
    const r = await fetchWithTimeout(1000, ok)('https://x');
    expect(await r.text()).toBe('hola');
  });

  it('supabase no reintenta una consulta que se quedó sin respuesta', async () => {
    let calls = 0;
    const hang = (() => {
      calls++;
      return new Promise<Response>(() => undefined);
    }) as typeof fetch;
    const sb = createClient('https://ejemplo.supabase.co', 'clave', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetchWithTimeout(50, hang) },
    });
    const { error } = await sb.from('expenses').select('id');
    expect(error).toBeTruthy();
    expect(calls).toBe(1);
  });

  it('respeta la cancelación de quien llama', async () => {
    const ctrl = new AbortController();
    const base = ((_: unknown, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('abortado'))))) as typeof fetch;
    const p = fetchWithTimeout(60_000, base)('https://x', { signal: ctrl.signal });
    ctrl.abort();
    await expect(p).rejects.toThrow('abortado');
  });
});

describe('cerrar sesión', () => {
  it('reset borra los datos pero conserva las preferencias del dispositivo', async () => {
    const s = new LocalStore(new MemoryKV());
    await s.load();
    s.setSettings({ userId: 'u1', baseCurrency: 'EUR', language: 'es', theme: 'dark', navLabels: true, autoLocation: false });
    s.insert('expenses', { id: 'e1' } as never);
    await s.reset();
    expect(s.all('expenses')).toEqual([]);
    expect(s.settings.userId).toBeNull();
    expect(s.settings).toMatchObject({ baseCurrency: 'EUR', language: 'es', theme: 'dark', navLabels: true, autoLocation: false });
  });
});
