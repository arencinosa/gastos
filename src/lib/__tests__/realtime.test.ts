import { createClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';
import { openRealtime } from '../realtime';

describe('openRealtime', () => {
  // sin servidor: el canal se suscribe pero nunca llega a conectar
  const supabase = createClient('http://127.0.0.1:9', 'clave', { auth: { persistSession: false, autoRefreshToken: false } });
  afterEach(async () => {
    await supabase.removeAllChannels();
    supabase.realtime.disconnect();
  });

  it('se puede volver a abrir mientras el anterior sigue suscrito', () => {
    const poke = () => {};
    // el anterior sigue en la lista hasta que el servidor confirma la baja, y entretanto puede seguir unido
    const first = openRealtime(supabase, 'u1', poke);
    let second: ReturnType<typeof openRealtime> | undefined;
    expect(() => (second = openRealtime(supabase, 'u1', poke))).not.toThrow();
    expect(second).not.toBe(first);
  });
});
